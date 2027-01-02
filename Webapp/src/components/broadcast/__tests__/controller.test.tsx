import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import toast from "react-hot-toast"
import { socketHub } from "../../../mocks/socketHub"
import { server } from "../../../mocks/server"
import {
	competitionInitialState,
	updateSelectedHeat
} from "../../../redux/atoms/competitions"
import { setupStore } from "../../../redux/store"
import { renderWithProviders } from "../../../testUtils"
import Arena from "../../arena/arena"
import ChiefJudge from "../../roles/chiefJudge/chiefJudge"
import OverlayController from "../controller"

jest.mock("../../roles/chiefJudge/WebSocketConnections")

beforeEach(() => {
	socketHub.reset()
	server.use(
		http.get("/api/heat/:id", ({ params }) =>
			HttpResponse.json({
				// Distinct from the global /api/heat *list* fixture ("Heat 1"/…)
				// so a future test with a selected competition can't collide.
				id: params.id,
				name: `Heat detail ${String(params.id)}`
			})
		)
	)
})

describe("OverlayController", () => {
	it("explains that a heat has no athletes instead of crashing", async () => {
		server.use(
			http.get("/api/getHeatInfo/:id", () => HttpResponse.json([]))
		)
		renderWithProviders(<OverlayController />, {
			preloadedState: {
				competitions: {
					selectedCompetition: "comp-1",
					selectedEvent: "event-1",
					selectedHeat: "heat-1"
				}
			}
		})

		expect(
			await screen.findByText(/This heat has no athletes/)
		).toBeInTheDocument()
	})

	it("warns the operator when the server can't be reached", async () => {
		socketHub.refuseConnections("broadcast_control")
		renderWithProviders(<OverlayController />)
		await waitFor(() =>
			expect(socketHub.emittedOn("broadcast_control")).toContainEqual([
				"broadcast_control",
				expect.anything()
			])
		)

		act(() =>
			socketHub.emit(
				"broadcast_control",
				"connect_error",
				new Error("unreachable")
			)
		)

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Not connected to the server"
		)
	})

	it("closes its broadcast socket when it unmounts", async () => {
		const { unmount } = renderWithProviders(<OverlayController />)

		await waitFor(() =>
			expect(socketHub.openCount("broadcast_control")).toBeGreaterThan(0)
		)
		unmount()

		await waitFor(() =>
			expect(
				socketHub.disconnectedCount("broadcast_control")
			).toBeGreaterThan(0)
		)
	})

	it("queues broadcasts on its own socket while that socket is still connecting", async () => {
		socketHub.refuseConnections("broadcast_control")
		const user = userEvent.setup({ delay: null })
		renderWithProviders(<OverlayController />)
		await waitFor(() =>
			expect(socketHub.openCount("broadcast_control")).toBeGreaterThan(0)
		)
		const openBeforeToggle = socketHub.openCount("broadcast_control")

		await user.click(screen.getByRole("button", { name: "ICF logo" }))

		await waitFor(() =>
			expect(socketHub.emittedOn("broadcast_control")).toContainEqual([
				"broadcast_control",
				expect.objectContaining({ showImageCard: false })
			])
		)
		expect(socketHub.openCount("broadcast_control")).toBe(openBeforeToggle)
	})

	describe("broadcast count around its socket connecting", () => {
		const broadcastCount = () =>
			socketHub
				.emittedOn("broadcast_control")
				.filter(([event]) => event === "broadcast_control").length
		const lastBroadcast = () =>
			socketHub
				.emittedOn("broadcast_control")
				.filter(([event]) => event === "broadcast_control")
				.at(-1)?.[1]
		const pause = () =>
			act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 400))
			})

		// The stream socket asks for the state on connect, the server relays
		// that request back to the controller itself (the hub does the same),
		// and the request-count socket connects too.
		const connectSockets = () =>
			act(() => socketHub.emit("broadcast_control", "connect"))

		it("sends its state once when it mounts and its sockets connect", async () => {
			renderWithProviders(<OverlayController />)
			await waitFor(() =>
				expect(
					socketHub.openCount("broadcast_control")
				).toBeGreaterThan(0)
			)

			connectSockets()
			await pause()

			expect(broadcastCount()).toBe(1)
		})

		it("answers a display's request with one more send", async () => {
			renderWithProviders(<OverlayController />)
			await waitFor(() =>
				expect(
					socketHub.openCount("broadcast_control")
				).toBeGreaterThan(0)
			)
			connectSockets()
			await pause()

			act(() =>
				socketHub.emit("broadcast_control", "request_broadcast_control")
			)
			await pause()

			expect(broadcastCount()).toBe(2)
		})

		it("sends only the latest state after a burst of changes", async () => {
			const user = userEvent.setup({ delay: null })
			renderWithProviders(<OverlayController />)
			await waitFor(() =>
				expect(
					socketHub.openCount("broadcast_control")
				).toBeGreaterThan(0)
			)
			connectSockets()
			await pause()
			const sentBefore = broadcastCount()

			await user.click(screen.getByRole("button", { name: "ICF logo" }))
			await user.click(screen.getByRole("button", { name: "ICF logo" }))
			await user.click(screen.getByRole("button", { name: "ICF logo" }))
			await pause()

			expect(broadcastCount()).toBe(sentBefore + 1)
			expect(lastBroadcast()).toEqual(
				expect.objectContaining({ showImageCard: false })
			)
		})
	})

	it("carries the pre-selected competition, event and heat into the first broadcast", async () => {
		renderWithProviders(<OverlayController />, {
			preloadedState: {
				competitions: {
					selectedCompetition: "comp-1",
					selectedEvent: "event-1",
					selectedHeat: "heat-1"
				}
			}
		})

		await waitFor(() =>
			expect(socketHub.emittedOn("broadcast_control")).toContainEqual([
				"broadcast_control",
				expect.objectContaining({
					selectedCompetition: "comp-1",
					selectedEvent: "event-1",
					selectedHeat: "heat-1"
				})
			])
		)
	})

	it("emits the ICF-logo toggle to subscribers", async () => {
		const user = userEvent.setup({ delay: null })
		renderWithProviders(<OverlayController />)
		await waitFor(() =>
			expect(socketHub.openCount("broadcast_control")).toBeGreaterThan(0)
		)

		// Precondition: the default (and the mount emit) has the logo ON, so
		// asserting OFF below is a genuine state change, not just the default.
		await waitFor(() =>
			expect(socketHub.emittedOn("broadcast_control")).toContainEqual([
				"broadcast_control",
				expect.objectContaining({ showImageCard: true })
			])
		)

		const logoTile = screen.getByRole("button", { name: "ICF logo" })
		expect(logoTile).toHaveAttribute("aria-pressed", "true")
		expect(within(logoTile).getByText("On air")).toBeInTheDocument()

		await user.click(logoTile)

		expect(logoTile).toHaveAttribute("aria-pressed", "false")
		expect(within(logoTile).getByText("Off")).toBeInTheDocument()

		await waitFor(() =>
			expect(socketHub.emittedOn("broadcast_control")).toContainEqual([
				"broadcast_control",
				expect.objectContaining({ showImageCard: false })
			])
		)
	})

	// Proves the client contract only — the controller emits what the arena
	// knows how to consume. The real server broadcast is covered by
	// e2e/tests/websocket.spec.ts.
	it("pushes the operator's changes through to the arena screen", async () => {
		socketHub.enableEcho("broadcast_control")
		const user = userEvent.setup({ delay: null })

		const { store: controllerStore } = renderWithProviders(
			<OverlayController />
		)
		renderWithProviders(<Arena />)

		await waitFor(() =>
			expect(
				socketHub.openCount("broadcast_control")
			).toBeGreaterThanOrEqual(2)
		)

		// The operator selects a heat on the controller.
		act(() => {
			controllerStore.dispatch(updateSelectedHeat("1"))
		})
		// Held as a ref: opening the modal marks the rest of the DOM
		// aria-hidden, so a role query can't find the button a second time.
		const summaryButton = screen.getByRole("button", {
			name: "Heat summary"
		})
		await user.click(summaryButton)

		// The arena, on its own separate store, shows the heat the operator picked.
		expect(await screen.findByText("Heat detail 1")).toBeInTheDocument()

		await user.click(summaryButton)
		await waitFor(() =>
			expect(screen.queryByText("Heat detail 1")).not.toBeInTheDocument()
		)
	})

	it("refuses to show the athlete overview until an athlete is selected", async () => {
		const user = userEvent.setup({ delay: null })
		renderWithProviders(<OverlayController />)

		await user.click(
			screen.getByRole("button", { name: "Athlete overview" })
		)

		expect(toast.error).toHaveBeenCalledWith(
			"Please select an athlete to use this feature"
		)
		expect(socketHub.emittedOn("broadcast_control")).not.toContainEqual([
			"broadcast_control",
			expect.objectContaining({ showAthleteOverview: true })
		])
	})

	it("shows the athlete overview for the selected athlete without touching other toggles", async () => {
		const user = userEvent.setup({ delay: null })
		renderWithProviders(<OverlayController />, {
			preloadedState: { competitions: { selectedHeat: "heat-1" } }
		})
		await waitFor(() =>
			expect(socketHub.emittedOn("broadcast_control")).toContainEqual([
				"broadcast_control",
				expect.objectContaining({
					selectedAthlete: expect.objectContaining({
						id: "athlete-1"
					})
				})
			])
		)

		await user.click(
			screen.getByRole("button", { name: "Athlete overview" })
		)

		await waitFor(() =>
			expect(socketHub.emittedOn("broadcast_control")).toContainEqual([
				"broadcast_control",
				expect.objectContaining({
					showAthleteOverview: true,
					showLiveRunScore: false,
					showImageCard: true
				})
			])
		)
	})

	it("no longer offers a separate timer toggle", () => {
		renderWithProviders(<OverlayController />)

		expect(
			screen.queryByRole("button", { name: "Show Timer" })
		).not.toBeInTheDocument()
	})

	it("refuses to show the competition overview until a competition is selected", async () => {
		const user = userEvent.setup({ delay: null })
		renderWithProviders(<OverlayController />)

		await user.click(
			screen.getByRole("button", { name: "Competition overview" })
		)

		expect(toast.error).toHaveBeenCalledWith(
			"Please select a competition to use this feature"
		)
		expect(socketHub.emittedOn("broadcast_control")).not.toContainEqual([
			"broadcast_control",
			expect.objectContaining({ showCompetitionOverview: true })
		])
	})

	describe("Leaderboard tower", () => {
		const lastEmitted = () => {
			const emits = socketHub.emittedOn("broadcast_control")

			return emits[emits.length - 1][1] as Record<string, unknown>
		}

		it("refuses to show the tower until a phase is selected", async () => {
			const user = userEvent.setup({ delay: null })
			renderWithProviders(<OverlayController />)

			await user.click(
				screen.getByRole("button", { name: "Leaderboard tower" })
			)

			expect(toast.error).toHaveBeenCalledWith(
				"Please select a phase to use this feature"
			)
			expect(socketHub.emittedOn("broadcast_control")).not.toContainEqual(
				[
					"broadcast_control",
					expect.objectContaining({ showLeaderboardTower: true })
				]
			)
		})

		it("turns only the tower on", async () => {
			const user = userEvent.setup({ delay: null })
			renderWithProviders(<OverlayController />, {
				preloadedState: { competitions: { selectedPhase: "phase-1" } }
			})
			await waitFor(() =>
				expect(lastEmitted()).toMatchObject({
					selectedPhase: "phase-1"
				})
			)
			const before = lastEmitted()

			await user.click(
				screen.getByRole("button", { name: "Leaderboard tower" })
			)

			await waitFor(() =>
				expect(lastEmitted()).toEqual({
					...before,
					showLeaderboardTower: true
				})
			)
		})

		it("starts with the default tower settings", async () => {
			renderWithProviders(<OverlayController />)

			await waitFor(() =>
				expect(lastEmitted()).toMatchObject({
					towerStyle: "timing",
					towerPlacesThrough: null,
					towerQualifierRows: null,
					towerClimb: true
				})
			)
			expect(
				screen.getByRole("button", { name: "Timing tower" })
			).toHaveAttribute("aria-pressed", "true")
			expect(
				screen.getByRole("combobox", {
					name: "Qualifiers above the bubble"
				})
			).toHaveTextContent("Show all that fit")
			expect(
				screen.getByRole("checkbox", { name: "Climb on new scores" })
			).toBeChecked()
		})

		it("carries places through, and an empty field as no cut line", async () => {
			const user = userEvent.setup({ delay: null })
			renderWithProviders(<OverlayController />)
			const placesThrough = screen.getByRole("spinbutton", {
				name: "Places through"
			})

			await user.type(placesThrough, "10")
			await waitFor(() =>
				expect(lastEmitted()).toMatchObject({ towerPlacesThrough: 10 })
			)

			await user.clear(placesThrough)
			await waitFor(() =>
				expect(lastEmitted()).toMatchObject({
					towerPlacesThrough: null
				})
			)
		})

		it("changes settings without touching any visibility flag", async () => {
			const user = userEvent.setup({ delay: null })
			renderWithProviders(<OverlayController />)
			await waitFor(() => expect(lastEmitted()).toBeDefined())
			const visibility = (state: Record<string, unknown>) =>
				Object.fromEntries(
					Object.entries(state).filter(([key]) =>
						key.startsWith("show")
					)
				)
			const before = visibility(lastEmitted())

			await user.click(screen.getByRole("button", { name: "Waterline" }))
			await user.click(
				screen.getByRole("combobox", {
					name: "Qualifiers above the bubble"
				})
			)
			await user.click(
				screen.getByRole("option", { name: "Cycle 3 at a time" })
			)
			await user.click(
				screen.getByRole("checkbox", { name: "Climb on new scores" })
			)

			await waitFor(() =>
				expect(lastEmitted()).toMatchObject({
					towerStyle: "waterline",
					towerQualifierRows: 3,
					towerClimb: false
				})
			)
			expect(visibility(lastEmitted())).toEqual(before)
		})
	})

	it("relays the operator's choice to list heats in the competition overview", async () => {
		const user = userEvent.setup({ delay: null })
		renderWithProviders(<OverlayController />, {
			preloadedState: { competitions: { selectedCompetition: "1" } }
		})

		await user.click(screen.getByRole("button", { name: "Heats" }))
		await user.click(
			screen.getByRole("button", { name: "Competition overview" })
		)

		await waitFor(() =>
			expect(socketHub.emittedOn("broadcast_control")).toContainEqual([
				"broadcast_control",
				expect.objectContaining({
					competitionOverviewList: "heats",
					showCompetitionOverview: true,
					selectedCompetition: "1"
				})
			])
		)
	})

	describe("Follow chief judge mode", () => {
		const chiefJudgePosition = {
			competitionId: "comp-1",
			heatId: "heat-9",
			athlete: {
				id: "athlete-2",
				first_name: "Sam",
				last_name: "Jones",
				bib: "7",
				scoresheet: "sheet-1"
			},
			runNumber: 1
		}

		const lastBroadcast = () =>
			socketHub
				.emittedOn("broadcast_control")
				.filter(([event]) => event === "broadcast_control")
				.at(-1)?.[1]

		const mountController = () => {
			renderWithProviders(<OverlayController />, {
				preloadedState: {
					competitions: {
						selectedCompetition: "comp-1"
					}
				}
			})

			return userEvent.setup({ delay: null })
		}

		it("switching to Follow emits followChiefJudge with the visibility flags unchanged", async () => {
			const user = mountController()
			await waitFor(() =>
				expect(lastBroadcast()).toEqual(
					expect.objectContaining({
						followChiefJudge: false,
						showImageCard: true
					})
				)
			)

			await user.click(
				screen.getByRole("button", { name: "Follow chief judge" })
			)

			await waitFor(() =>
				expect(lastBroadcast()).toEqual(
					expect.objectContaining({
						followChiefJudge: true,
						showImageCard: true,
						showLiveRunScore: false
					})
				)
			)
		})

		it("disables competition, heat, paddler and run but not event and phase", async () => {
			const user = mountController()
			await screen.findByText("Select Event")

			await user.click(
				screen.getByRole("button", { name: "Follow chief judge" })
			)

			const followedPickers = await screen.findAllByTestId(
				"followed-picker"
			)
			const followedText = followedPickers
				.map((picker) => picker.textContent)
				.join(" ")
			followedPickers.forEach((picker) =>
				expect(picker).toHaveAttribute("inert")
			)
			expect(followedText).toContain("Select Competition")
			expect(followedText).toContain("No Heats in Competition")
			expect(followedText).not.toContain("Select Event")
			expect(followedText).not.toContain("Select Phase")
			expect(screen.getByText("Select Event")).toBeInTheDocument()
			expect(screen.getByRole("alert")).toHaveTextContent(
				"Waiting for chief judge"
			)
		})

		it("names the chief judge's athlete and run in the info message", async () => {
			const user = mountController()
			await user.click(
				screen.getByRole("button", { name: "Follow chief judge" })
			)
			await waitFor(() =>
				expect(
					socketHub.openCount("chief_judge_selection")
				).toBeGreaterThan(0)
			)

			act(() => {
				socketHub.emit(
					"chief_judge_selection",
					"chief_judge_selection",
					chiefJudgePosition
				)
			})

			await waitFor(() =>
				expect(screen.getByRole("alert")).toHaveTextContent(
					"Sam Jones, run 2"
				)
			)
		})

		it("shows the heat summary from the controller's own heat until a chief judge position arrives", async () => {
			const store = setupStore({
				competitions: {
					...competitionInitialState,
					selectedCompetition: "comp-1",
					selectedHeat: "heat-1"
				}
			})
			renderWithProviders(<OverlayController />, { store })
			const user = userEvent.setup({ delay: null })
			await user.click(
				screen.getByRole("button", { name: "Follow chief judge" })
			)
			await screen.findAllByTestId("followed-picker")

			await user.click(
				screen.getByRole("button", { name: "Heat summary" })
			)

			await waitFor(() =>
				expect(lastBroadcast()).toEqual(
					expect.objectContaining({
						followChiefJudge: true,
						showHeatSummary: true
					})
				)
			)
		})

		it("switching back to Manual re-enables every picker and turns following off", async () => {
			const user = mountController()
			await user.click(
				screen.getByRole("button", { name: "Follow chief judge" })
			)
			await screen.findAllByTestId("followed-picker")

			await user.click(screen.getByRole("button", { name: "Manual" }))

			await waitFor(() =>
				expect(lastBroadcast()).toEqual(
					expect.objectContaining({ followChiefJudge: false })
				)
			)
			expect(screen.queryAllByTestId("followed-picker")).toHaveLength(0)
			expect(screen.queryByRole("alert")).not.toBeInTheDocument()
			expect(screen.getByText("Select Competition")).toBeInTheDocument()
		})
	})

	it("re-sends its current state when a display asks for it", async () => {
		const user = userEvent.setup({ delay: null })
		renderWithProviders(<OverlayController />)
		await user.click(
			screen.getByRole("button", { name: "Follow chief judge" })
		)
		const broadcasts = () =>
			socketHub
				.emittedOn("broadcast_control")
				.filter(([event]) => event === "broadcast_control")
		await waitFor(() =>
			expect(broadcasts().at(-1)?.[1]).toEqual(
				expect.objectContaining({ followChiefJudge: true })
			)
		)
		const sentBeforeRequest = broadcasts().length

		act(() => {
			socketHub.emit("broadcast_control", "request_broadcast_control")
		})

		await waitFor(() =>
			expect(broadcasts().length).toBeGreaterThan(sentBeforeRequest)
		)
		expect(broadcasts().at(-1)?.[1]).toEqual(
			expect.objectContaining({ followChiefJudge: true })
		)
	})

	// The controller, chief judge and arena each run on their own store, as on
	// separate devices; the echoing hub stands in for the server relay.
	it("a reloaded arena recovers Follow mode and shows the chief judge's athlete", async () => {
		socketHub.enableEcho("broadcast_control")
		socketHub.enableEcho("chief_judge_selection")
		const user = userEvent.setup({ delay: null })

		renderWithProviders(<OverlayController />)
		renderWithProviders(<ChiefJudge />, {
			preloadedState: {
				competitions: {
					selectedCompetition: "comp-1",
					selectedHeat: "heat-1"
				}
			}
		})
		await user.click(
			screen.getByRole("button", { name: "Follow chief judge" })
		)
		await screen.findByTestId("chief-judge-page")
		// The controller and chief judge each hold a chief_judge_selection
		// socket; wait for both so the arena's own socket is the next one.
		await waitFor(() =>
			expect(socketHub.openCount("chief_judge_selection")).toBe(2)
		)

		// The arena opens after the controller and chief judge have settled,
		// as a display reloaded mid-event would.
		renderWithProviders(<Arena />)
		act(() => {
			socketHub.emit("broadcast_control", "connect")
		})
		await waitFor(() =>
			expect(socketHub.openCount("chief_judge_selection")).toBe(3)
		)
		act(() => {
			socketHub.emit("chief_judge_selection", "connect")
		})

		// "SMITH" also appears on the chief judge's own paddler picker.
		await waitFor(() =>
			expect(screen.getAllByText("SMITH").length).toBeGreaterThan(1)
		)
	})
})
