import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { validate as validateUuid, version as uuidVersion } from "uuid"
import { server } from "../../../../mocks/server"
import { socketHub } from "../../../../mocks/socketHub"
import { competitionInitialState } from "../../../../redux/atoms/competitions"
import { scoringInitialState } from "../../../../redux/atoms/scoring"
import { renderWithProviders } from "../../../../testUtils"
import Scribe from "../Scribe"

jest.mock("../../chiefJudge/WebSocketConnections")

const move = {
	id: "test-move-1",
	name: "Cartwheel",
	fl_score: 10,
	rb_score: 20,
	direction: "LR",
	sheet_id: "sheet-1"
}

interface ScorePost {
	heatId: string
	athleteId: string
	moves: {
		id: string
		move_id: string
		direction: string
		seconds?: number
	}[]
	mysteryMultiplier: number | null | undefined
	requestId: string
}
let scorePosts: ScorePost[]

const renderScribe = () =>
	renderWithProviders(<Scribe scribeNumber="1" />, {
		preloadedState: {
			competitions: { ...competitionInitialState, selectedHeat: "heat-1" }
		}
	})

/** The scored-move list element, once the page is past its "loading" state. */
const moveListEl = () => screen.findByTestId("scored-move-list")

/** MSW: the judge already has one recorded move (test-move-1, direction L). */
const seedExistingMove = () =>
	server.use(
		http.get(
			"/api/getAthleteMovesAndBonuses/:heatId/:athleteId/:runNumber",
			() =>
				HttpResponse.json({
					moves: [
						{
							id: "existing-1",
							move_id: "test-move-1",
							heat_id: "heat-1",
							run_number: 0,
							phase_id: "phase-1",
							judge_id: "1",
							athlete_id: "athlete-1",
							direction: "L"
						}
					],
					bonuses: []
				})
		)
	)

beforeEach(() => {
	socketHub.reset()
	scorePosts = []
	server.use(
		http.get("/api/availablemoves", () => HttpResponse.json([move])),
		http.post(
			"/api/addUpdateAthleteScore/:heatId/:athleteId/:runNumber/:judgeId",
			async ({ params, request }) => {
				const body = (await request.json()) as {
					moves: ScorePost["moves"]
					mystery_multiplier?: number | null
					request_id: string
				}
				scorePosts.push({
					heatId: String(params.heatId),
					athleteId: String(params.athleteId),
					moves: body.moves ?? [],
					mysteryMultiplier: body.mystery_multiplier,
					requestId: body.request_id
				})

				return HttpResponse.json({ success: true })
			}
		)
	)
})

describe("Scribe", () => {
	it("records a move on the judge's screen when its direction is tapped", async () => {
		const user = userEvent.setup({ delay: null })
		renderScribe()

		await user.click(await screen.findByTestId("button-test-move-1-l"))

		const list = within(await moveListEl())
		expect(await list.findByText("Cartwheel")).toBeInTheDocument()
		expect(list.getByText("L")).toBeInTheDocument()

		// A POST carrying the tapped move reaches the server — not just the
		// empty mount-time save (known issue #6).
		await waitFor(() =>
			expect(
				scorePosts.some(
					(p) =>
						p.heatId === "heat-1" &&
						p.athleteId === "athlete-1" &&
						p.moves.some(
							(m) =>
								m.move_id === "test-move-1" &&
								m.direction === "L"
						)
				)
			).toBe(true)
		)
	})

	it("carries the earlier moves in the submission a later tap sends", async () => {
		const user = userEvent.setup({ delay: null })
		renderScribe()

		await user.click(await screen.findByTestId("button-test-move-1-l"))
		await waitFor(() =>
			expect(scorePosts.some((p) => p.moves.length === 1)).toBe(true)
		)

		await user.click(screen.getByTestId("button-test-move-1-r"))

		await waitFor(() =>
			expect(
				scorePosts[scorePosts.length - 1].moves.map(
					({ move_id, direction }) => ({ move_id, direction })
				)
			).toEqual([
				{ move_id: "test-move-1", direction: "L" },
				{ move_id: "test-move-1", direction: "R" }
			])
		)
	})

	it("blocks scoring and shows a notice while the run is locked", async () => {
		server.use(
			http.get("/api/run_status/", () =>
				HttpResponse.json([
					{
						id: "status-1",
						heat_id: "heat-1",
						run_number: 0,
						phase_id: "phase-1",
						athlete_id: "athlete-1",
						locked: true,
						did_not_start: false
					}
				])
			)
		)
		renderScribe()

		expect(
			await screen.findByText("Run has been locked by chief judge")
		).toBeInTheDocument()
		expect(screen.getByTestId("button-test-move-1-l")).toBeDisabled()

		const list = within(await moveListEl())
		expect(list.queryByText("Cartwheel")).not.toBeInTheDocument()
		expect(scorePosts).toHaveLength(0)
	})

	it("blocks scoring and shows a notice when the selected run doesn't exist for the athlete", async () => {
		server.use(
			http.get("/api/getHeatInfo/:heatId", ({ params }) =>
				HttpResponse.json([
					{
						athlete_heat_id: "ah-1",
						heat_id: params.heatId,
						athlete_id: "athlete-1",
						phase_id: "phase-1",
						number_of_runs: 1,
						number_of_runs_for_score: 1,
						scoresheet: "sheet-1",
						first_name: "John",
						last_name: "Smith",
						affiliation: "GBR",
						bib: "42",
						event_name: "Test Event"
					}
				])
			)
		)
		renderWithProviders(<Scribe scribeNumber="1" />, {
			preloadedState: {
				competitions: {
					...competitionInitialState,
					selectedHeat: "heat-1"
				},
				score: { ...scoringInitialState, selectedRun: 1 } // run 2, out of range
			}
		})

		expect(
			await screen.findByText(/John Smith is only scored for 1 run/)
		).toBeInTheDocument()
		expect(await screen.findByTestId("button-test-move-1-l")).toBeDisabled()

		const list = within(await moveListEl())
		expect(list.queryByText("Cartwheel")).not.toBeInTheDocument()
		expect(scorePosts).toHaveLength(0)
	})

	it("shows the judge's previously recorded moves when the page opens", async () => {
		seedExistingMove()
		renderScribe()

		const list = within(await moveListEl())
		expect(await list.findByText("Cartwheel")).toBeInTheDocument()
		expect(list.getByText("L")).toBeInTheDocument()
	})

	// The load effect populates the store from the server; that must not trip
	// the auto-submit effect into echoing the same data straight back (two
	// scribe devices on one judge would otherwise stomp each other).
	it("does not re-save the judge's scores merely for loading them", async () => {
		seedExistingMove()
		renderScribe()

		const list = within(await moveListEl())
		expect(await list.findByText("Cartwheel")).toBeInTheDocument()

		await new Promise((resolve) => setTimeout(resolve, 300))
		expect(scorePosts).toHaveLength(0)
	})

	it("sends a v7 identifier that increases across successive edits", async () => {
		const user = userEvent.setup({ delay: null })
		renderScribe()

		await user.click(await screen.findByTestId("button-test-move-1-l"))
		await waitFor(() => expect(scorePosts).toHaveLength(1))

		await user.click(screen.getByTestId("button-test-move-1-r"))
		await waitFor(() => expect(scorePosts).toHaveLength(2))

		const [first, second] = scorePosts
		expect(validateUuid(first.requestId)).toBe(true)
		expect(uuidVersion(first.requestId)).toBe(7)
		expect(uuidVersion(second.requestId)).toBe(7)
		expect(second.requestId > first.requestId).toBe(true)
	})

	it("keeps showing local state and stays usable after a 409", async () => {
		server.use(
			http.post(
				"/api/addUpdateAthleteScore/:heatId/:athleteId/:runNumber/:judgeId",
				() => HttpResponse.json({ detail: "stale" }, { status: 409 })
			)
		)
		const user = userEvent.setup({ delay: null })
		renderScribe()

		await user.click(await screen.findByTestId("button-test-move-1-l"))

		const list = within(await moveListEl())
		expect(await list.findByText("Cartwheel")).toBeInTheDocument()

		await user.click(screen.getByTestId("button-test-move-1-r"))
		expect(list.getAllByText("Cartwheel")).toHaveLength(2)
	})

	describe("on a squirt scoresheet", () => {
		const mush = {
			id: "mush",
			name: "Mystery/Mush",
			fl_score: 20,
			rb_score: 0,
			direction: "T",
			sheet_id: "sheet-1"
		}

		const useSquirtSheet = () =>
			server.use(
				http.get("/api/scoresheet", () =>
					HttpResponse.json([
						{
							id: "sheet-1",
							name: "Squirt",
							uses_mystery_multiplier: true
						}
					])
				),
				http.get("/api/availablemoves", () =>
					HttpResponse.json([move, mush])
				)
			)

		it("submits the selected depth with the judge's moves", async () => {
			useSquirtSheet()
			const user = userEvent.setup({ delay: null })
			renderScribe()

			await user.click(await screen.findByTestId("depth-1.6"))

			await waitFor(() =>
				expect(
					scorePosts[scorePosts.length - 1].mysteryMultiplier
				).toBe(1.6)
			)
		})

		it("sends no depth once the judge goes back to 1.0", async () => {
			useSquirtSheet()
			const user = userEvent.setup({ delay: null })
			renderScribe()

			await user.click(await screen.findByTestId("depth-1.6"))
			await waitFor(() => expect(scorePosts.length).toBeGreaterThan(0))
			await user.click(screen.getByTestId("depth-1.0"))

			await waitFor(() =>
				expect(
					scorePosts[scorePosts.length - 1].mysteryMultiplier
				).toBeNull()
			)
		})

		it("shows a recorded depth when the run loads, without saving it again", async () => {
			useSquirtSheet()
			server.use(
				http.get(
					"/api/getAthleteMovesAndBonuses/:heatId/:athleteId/:runNumber",
					() =>
						HttpResponse.json({
							moves: [],
							bonuses: [],
							mystery_multipliers: { 1: 1.6 }
						})
				)
			)
			renderScribe()

			expect(await screen.findByTestId("depth-1.6")).toHaveAttribute(
				"aria-pressed",
				"true"
			)
			await new Promise((resolve) => setTimeout(resolve, 300))
			expect(scorePosts).toHaveLength(0)
		})

		it("drops an accidental mush from the next submission when it is removed", async () => {
			useSquirtSheet()
			const recorded = (id: string, seconds: number) => ({
				id,
				move_id: "mush",
				heat_id: "heat-1",
				run_number: 0,
				phase_id: "phase-1",
				judge_id: "1",
				athlete_id: "athlete-1",
				direction: "T",
				seconds
			})
			server.use(
				http.get(
					"/api/getAthleteMovesAndBonuses/:heatId/:athleteId/:runNumber",
					() =>
						HttpResponse.json({
							moves: [recorded("keep", 4), recorded("oops", 0)],
							bonuses: []
						})
				)
			)
			renderScribe()
			await screen.findByTestId("seconds-oops")

			fireEvent.doubleClick(screen.getByTestId("scored-remove-oops"))

			await waitFor(() =>
				expect(
					scorePosts[scorePosts.length - 1].moves.map((m) => [
						m.id,
						m.seconds
					])
				).toEqual([["keep", 4]])
			)
		})

		describe("across athletes and failures", () => {
			const athlete = (id: string, scoresheet: string, bib: string) => ({
				athlete_heat_id: `ah-${id}`,
				heat_id: "heat-1",
				athlete_id: id,
				phase_id: "phase-1",
				number_of_runs: 3,
				number_of_runs_for_score: 2,
				scoresheet,
				first_name: id,
				last_name: "Paddler",
				affiliation: "GBR",
				bib,
				event_name: "Test Event"
			})

			const serveHeat = ({
				sheets,
				depths
			}: {
				sheets: Record<string, boolean>
				depths: Record<string, number>
			}) => {
				server.use(
					http.get("/api/getHeatInfo/:heatId", () =>
						HttpResponse.json([
							athlete("athlete-1", "sheet-1", "1"),
							athlete("athlete-2", "sheet-2", "2")
						])
					),
					http.get("/api/scoresheet", () =>
						HttpResponse.json(
							Object.entries(sheets).map(([id, flag]) => ({
								id,
								name: id,
								uses_mystery_multiplier: flag
							}))
						)
					),
					http.get(
						"/api/getAthleteMovesAndBonuses/:heatId/:athleteId/:runNumber",
						({ params }) => {
							const depth = depths[String(params.athleteId)]

							return HttpResponse.json({
								moves: [],
								bonuses: [],
								mystery_multipliers: depth ? { 1: depth } : {}
							})
						}
					)
				)
			}

			const nextPaddler = async (
				user: ReturnType<typeof userEvent.setup>
			) => {
				await user.click(screen.getByTestId("button-next-paddler"))
				await screen.findByText("athlete-2")
			}

			const postsFor = (athleteId: string) =>
				scorePosts.filter((p) => p.athleteId === athleteId)

			it("hides the depth control and posts no depth after moving to a surface athlete", async () => {
				serveHeat({
					sheets: { "sheet-1": true, "sheet-2": false },
					depths: { "athlete-1": 1.6 }
				})
				const user = userEvent.setup({ delay: null })
				renderScribe()
				expect(await screen.findByTestId("depth-1.6")).toHaveAttribute(
					"aria-pressed",
					"true"
				)

				await nextPaddler(user)

				await waitFor(() =>
					expect(
						screen.queryByTestId("depth-selector")
					).not.toBeInTheDocument()
				)
				await user.click(
					await screen.findByTestId("button-test-move-1-l")
				)
				await waitFor(() =>
					expect(postsFor("athlete-2").length).toBeGreaterThan(0)
				)
				postsFor("athlete-2").forEach((p) =>
					expect(p.mysteryMultiplier ?? null).toBeNull()
				)
			})

			it("shows each athlete's own recorded depth and never posts the other's", async () => {
				serveHeat({
					sheets: { "sheet-1": true, "sheet-2": true },
					depths: { "athlete-1": 1.2, "athlete-2": 1.8 }
				})
				const user = userEvent.setup({ delay: null })
				renderScribe()
				expect(await screen.findByTestId("depth-1.2")).toHaveAttribute(
					"aria-pressed",
					"true"
				)
				await user.click(
					await screen.findByTestId("button-test-move-1-l")
				)
				await waitFor(() =>
					expect(postsFor("athlete-1").length).toBeGreaterThan(0)
				)

				await nextPaddler(user)

				await waitFor(() =>
					expect(screen.getByTestId("depth-1.8")).toHaveAttribute(
						"aria-pressed",
						"true"
					)
				)
				await user.click(
					await screen.findByTestId("button-test-move-1-l")
				)
				await waitFor(() =>
					expect(postsFor("athlete-2").length).toBeGreaterThan(0)
				)
				postsFor("athlete-1").forEach((p) =>
					expect(p.mysteryMultiplier).toBe(1.2)
				)
				postsFor("athlete-2").forEach((p) =>
					expect(p.mysteryMultiplier).toBe(1.8)
				)
			})

			it("keeps the depth on screen after a failed submission and sends it next time", async () => {
				serveHeat({
					sheets: { "sheet-1": true, "sheet-2": true },
					depths: {}
				})
				let failNext = true
				server.use(
					http.post(
						"/api/addUpdateAthleteScore/:heatId/:athleteId/:runNumber/:judgeId",
						async ({ params, request }) => {
							const body = (await request.json()) as {
								moves: ScorePost["moves"]
								mystery_multiplier?: number | null
								request_id: string
							}
							if (failNext) {
								failNext = false

								return HttpResponse.json(
									{ detail: "boom" },
									{ status: 500 }
								)
							}
							scorePosts.push({
								heatId: String(params.heatId),
								athleteId: String(params.athleteId),
								moves: body.moves ?? [],
								mysteryMultiplier: body.mystery_multiplier,
								requestId: body.request_id
							})

							return HttpResponse.json({ success: true })
						}
					)
				)
				const user = userEvent.setup({ delay: null })
				renderScribe()

				await user.click(await screen.findByTestId("depth-1.6"))

				await waitFor(() => expect(failNext).toBe(false))
				expect(screen.getByTestId("depth-1.6")).toHaveAttribute(
					"aria-pressed",
					"true"
				)
				await user.click(screen.getByTestId("button-test-move-1-l"))
				await waitFor(() =>
					expect(
						scorePosts[scorePosts.length - 1]?.mysteryMultiplier
					).toBe(1.6)
				)
			})
		})
	})
})
