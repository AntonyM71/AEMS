import { setupListeners } from "@reduxjs/toolkit/query"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import { server } from "../../../../mocks/server"
import {
	renderWithProviders,
	waitForQueriesToSettle
} from "../../../../testUtils"
import { InfoBar } from "../InfoBar"

describe("InfoBar", () => {
	const mockPaddlerInfo = {
		id: "1",
		first_name: "John",
		last_name: "Doe",
		bib: "123",
		scoresheet: "sheet1"
	}

	const cartwheel = {
		id: "move-1",
		name: "Cartwheel",
		direction: "LR" as const,
		fl_score: 10,
		rb_score: 20
	}
	const scoredMove = {
		id: "scored-1",
		moveId: "move-1",
		direction: "L" as const
	}
	const huge = {
		id: "bonus-1",
		sheet_id: "sheet1",
		move_id: "move-1",
		name: "Huge",
		score: 50
	}

	const renderInfoBar = (
		isFetchingScoredMoves = false,
		{
			availableMoves = [],
			scoredMoves = []
		}: {
			availableMoves?: (typeof cartwheel)[]
			scoredMoves?: (typeof scoredMove)[]
		} = {}
	) =>
		renderWithProviders(
			<InfoBar
				paddlerInfo={mockPaddlerInfo}
				availableMoves={availableMoves}
				isFetchingScoredMoves={isFetchingScoredMoves}
			/>,
			{ preloadedState: { score: { scoredMoves } } }
		)

	beforeEach(() => {
		server.use(
			http.get("/api/availablebonuses", () => HttpResponse.json([]))
		)
	})

	it("renders basic info with minimal props", () => {
		renderInfoBar()

		// Check if basic paddler info is displayed
		expect(screen.getByText("John")).toBeInTheDocument()
		expect(screen.getByText("DOE")).toBeInTheDocument()
		expect(screen.getByText("123")).toBeInTheDocument()
	})

	it("shows loading skeleton when isFetchingScoredMoves is true", () => {
		renderInfoBar(true)

		expect(screen.getByTestId("loading-skeleton")).toBeInTheDocument()
	})

	it("opens and closes Heat Scores modal", () => {
		renderInfoBar()

		// Open modal
		const heatScoresButton = screen.getByText("Heat Scores")
		fireEvent.click(heatScoresButton)

		// Check if modal is open
		expect(screen.getByRole("presentation")).toBeInTheDocument()

		// Close modal by clicking escape key
		fireEvent.keyDown(screen.getByRole("presentation"), {
			key: "Escape",
			code: "Escape"
		})

		// Wait for modal to close
		expect(screen.queryByRole("presentation")).not.toBeInTheDocument()
	})

	it("displays current score", () => {
		renderInfoBar()

		expect(screen.getByText("Score:")).toBeInTheDocument()
		expect(screen.getByText("0")).toBeInTheDocument() // Initial score should be 0
	})

	it("shows a scored move's name and bonus chip from the scoresheet, with no flash of Unknown", async () => {
		server.use(
			http.get("/api/availablebonuses", () => HttpResponse.json([huge]))
		)

		renderInfoBar(false, {
			availableMoves: [cartwheel],
			scoredMoves: [scoredMove]
		})

		// Bonuses haven't resolved yet: no misleading "Unknown".
		expect(screen.queryByText("Unknown")).not.toBeInTheDocument()

		expect(await screen.findByText("Cartwheel")).toBeInTheDocument()
		expect(
			screen.getByTestId("scored-remove-scored-1-bonus-1")
		).toBeInTheDocument()
	})

	it("shows a placeholder, not Unknown, while the scoresheet's moves are still loading", async () => {
		const { store } = renderWithProviders(
			<InfoBar
				paddlerInfo={mockPaddlerInfo}
				availableMoves={undefined}
				isFetchingScoredMoves={false}
			/>,
			{ preloadedState: { score: { scoredMoves: [scoredMove] } } }
		)

		await waitFor(() =>
			expect(
				Object.values(store.getState().aemsApi.queries).map(
					(q) => q?.status
				)
			).toContain("fulfilled")
		)
		expect(screen.queryByText("Unknown")).not.toBeInTheDocument()
		expect(screen.queryByTestId("scored-move-list")).not.toBeInTheDocument()
	})

	it("recovers the scoresheet's bonuses after a reconnect, without a page refresh", async () => {
		let bonusRequests = 0
		server.use(
			http.get("/api/availablebonuses", () => {
				bonusRequests += 1
				if (bonusRequests === 1) {
					return HttpResponse.error()
				}

				return HttpResponse.json([huge])
			})
		)

		const { store } = renderInfoBar(false, {
			availableMoves: [cartwheel],
			scoredMoves: [scoredMove]
		})
		const unsubscribe = setupListeners(store.dispatch)

		await waitFor(() => expect(bonusRequests).toBeGreaterThan(0))
		expect(
			screen.queryByTestId("scored-remove-scored-1-bonus-1")
		).not.toBeInTheDocument()

		act(() => {
			window.dispatchEvent(new Event("online"))
		})

		expect(
			await screen.findByTestId("scored-remove-scored-1-bonus-1")
		).toBeInTheDocument()

		unsubscribe()
	})

	it("blocks bonus actions on sheet switch and retries a failed relationship load", async () => {
		let release!: () => void
		const pending = new Promise<void>((resolve) => {
			release = resolve
		})
		let secondRequests = 0
		server.use(
			http.get("/api/availablebonuses", () =>
				HttpResponse.json([
					huge,
					{ ...huge, id: "bonus-2", name: "Air" }
				])
			),
			http.get(
				"/api/scoresheet/:id/bonusRelationships",
				async ({ params }) => {
					if (params.id === "sheet1") {
						return HttpResponse.json([])
					}
					secondRequests += 1
					if (secondRequests === 1) {
						await pending

						return HttpResponse.error()
					}

					return HttpResponse.json([
						{
							kind: "includes",
							bonus_name: "Huge",
							related_bonus_name: "Air"
						}
					])
				}
			)
		)
		const { rerender, store } = renderInfoBar(false, {
			availableMoves: [cartwheel],
			scoredMoves: [scoredMove]
		})
		await screen.findByTestId("scored-remove-scored-1-bonus-1")
		rerender(
			<InfoBar
				paddlerInfo={{ ...mockPaddlerInfo, scoresheet: "sheet2" }}
				availableMoves={[cartwheel]}
				isFetchingScoredMoves={false}
			/>
		)
		expect(
			screen.queryByTestId("scored-remove-scored-1-bonus-1")
		).not.toBeInTheDocument()
		act(() => {
			release()
		})
		fireEvent.click(
			await screen.findByRole("button", {
				name: "Retry loading bonus relationships"
			})
		)
		expect(
			await screen.findByTestId("scored-remove-scored-1-bonus-1")
		).toBeInTheDocument()
		fireEvent.click(screen.getByTestId("scored-remove-scored-1-bonus-1"))
		expect(
			store
				.getState()
				.score.scoredBonuses.map((b) => b.bonusId)
				.sort()
		).toEqual(["bonus-1", "bonus-2"])
	})
})

describe("InfoBar on a squirt scoresheet", () => {
	const paddler = {
		id: "1",
		first_name: "John",
		last_name: "Doe",
		bib: "123",
		scoresheet: "squirt-sheet"
	}
	const timed = {
		id: "mush",
		name: "Mystery/Mush",
		direction: "T" as const,
		fl_score: 20,
		rb_score: 0
	}
	const bigMove = {
		id: "big",
		name: "Big Move",
		direction: "LR" as const,
		fl_score: 345,
		rb_score: 0
	}
	const instance = (id: string, seconds: number) => ({
		id,
		moveId: "mush",
		direction: "T" as const,
		seconds
	})

	const serveSheet = (uses_mystery_multiplier: boolean) =>
		server.use(
			http.get("/api/availablebonuses", () => HttpResponse.json([])),
			http.get("/api/scoresheet", () =>
				HttpResponse.json([
					{
						id: "squirt-sheet",
						name: "Squirt",
						uses_mystery_multiplier
					}
				])
			)
		)

	const renderSquirt = ({
		scoredMoves = [],
		mysteryMultiplier = 1,
		isRunLocked = false
	}: {
		scoredMoves?: {
			id: string
			moveId: string
			direction: "T" | "L"
			seconds?: number
		}[]
		mysteryMultiplier?: number
		isRunLocked?: boolean
	} = {}) =>
		renderWithProviders(
			<InfoBar
				paddlerInfo={paddler}
				availableMoves={[timed, bigMove]}
				isFetchingScoredMoves={false}
				isRunLocked={isRunLocked}
			/>,
			{ preloadedState: { score: { scoredMoves, mysteryMultiplier } } }
		)

	it("shows the depth control when the scoresheet uses the multiplier", async () => {
		serveSheet(true)
		renderSquirt()

		expect(await screen.findByTestId("depth-selector")).toBeInTheDocument()
		expect(screen.getByTestId("depth-1.0")).toHaveAttribute(
			"aria-pressed",
			"true"
		)
		expect(screen.getByTestId("depth-name")).toHaveTextContent("No mystery")
	})

	it("hides the depth control on a scoresheet without the multiplier", async () => {
		serveSheet(false)
		const { store } = renderSquirt()

		await waitForQueriesToSettle(store)
		expect(screen.getByText("Score:")).toBeVisible()
		expect(screen.queryByTestId("depth-selector")).not.toBeInTheDocument()
	})

	it("records the depth that is tapped", async () => {
		serveSheet(true)
		const { store } = renderSquirt()

		fireEvent.click(await screen.findByTestId("depth-1.6"))

		expect(store.getState().score.mysteryMultiplier).toBe(1.6)
		expect(screen.getByTestId("depth-name")).toHaveTextContent(
			"Chest under"
		)
	})

	it("nudges between two depths and highlights none of them", async () => {
		serveSheet(true)
		const { store } = renderSquirt({ mysteryMultiplier: 1.4 })

		fireEvent.click(await screen.findByTestId("depth-up"))

		expect(store.getState().score.mysteryMultiplier).toBe(1.5)
		expect(screen.getByTestId("depth-name")).toHaveTextContent(
			"Between depths"
		)
		expect(screen.getByTestId("depth-1.4")).toHaveAttribute(
			"aria-pressed",
			"false"
		)
		expect(screen.getByTestId("depth-1.6")).toHaveAttribute(
			"aria-pressed",
			"false"
		)
	})

	it("stops nudging at either end of the scale", async () => {
		serveSheet(true)
		renderSquirt({ mysteryMultiplier: 1 })
		expect(await screen.findByTestId("depth-down")).toBeDisabled()
		expect(screen.getByTestId("depth-up")).toBeEnabled()
	})

	it("stops nudging deeper than 2.0", async () => {
		serveSheet(true)
		renderSquirt({ mysteryMultiplier: 2 })
		expect(await screen.findByTestId("depth-up")).toBeDisabled()
	})

	it("disables the depth control while the run is locked", async () => {
		serveSheet(true)
		renderSquirt({ isRunLocked: true })

		expect(await screen.findByTestId("depth-1.6")).toBeDisabled()
		expect(screen.getByTestId("depth-up")).toBeDisabled()
	})

	it("disables every depth control while the run is loading, and enables them after", async () => {
		serveSheet(true)
		const { rerender } = renderWithProviders(
			<InfoBar
				paddlerInfo={paddler}
				availableMoves={[timed, bigMove]}
				isFetchingScoredMoves
				isRunLocked={false}
			/>,
			{ preloadedState: { score: { mysteryMultiplier: 1.5 } } }
		)

		await screen.findByTestId("depth-selector")
		const controls = () => [
			...[1.0, 1.2, 1.4, 1.6, 1.8, 2.0].map((d) =>
				screen.getByTestId(`depth-${d.toFixed(1)}`)
			),
			screen.getByTestId("depth-down"),
			screen.getByTestId("depth-up")
		]
		controls().forEach((c) => expect(c).toBeDisabled())

		rerender(
			<InfoBar
				paddlerInfo={paddler}
				availableMoves={[timed, bigMove]}
				isFetchingScoredMoves={false}
				isRunLocked={false}
			/>
		)

		controls().forEach((c) => expect(c).toBeEnabled())
	})

	it("shows the multiplied score and the sum behind it", async () => {
		serveSheet(true)
		renderSquirt({
			scoredMoves: [{ id: "s1", moveId: "big", direction: "L" }],
			mysteryMultiplier: 1.6
		})

		expect(await screen.findByText("552.00")).toBeInTheDocument()
		expect(screen.getByText("345 × 1.6")).toBeInTheDocument()
	})

	it("marks only the third mush as not counted", async () => {
		serveSheet(true)
		renderSquirt({
			scoredMoves: [instance("a", 4), instance("b", 2), instance("c", 1)]
		})

		expect(await screen.findAllByText("Mystery/Mush")).toHaveLength(3)
		expect(screen.getAllByText("Not counted")).toHaveLength(1)
		expect(screen.queryByTestId("points-a")).not.toBeInTheDocument()
	})

	it("offers only the bonuses a mush can actually score", async () => {
		serveSheet(true)
		server.use(
			http.get("/api/availablebonuses", () =>
				HttpResponse.json([
					{ id: "b0", move_id: "mush", name: "Clean", score: 0 },
					{ id: "b1", move_id: "mush", name: "Heli", score: 20 }
				])
			)
		)
		renderSquirt({ scoredMoves: [instance("a", 3)] })

		await screen.findByTestId("seconds-a")

		expect(await screen.findByText("H")).toBeInTheDocument()
		expect(screen.queryByText("C")).not.toBeInTheDocument()
	})

	it("adds a second to a mush and updates the live score", async () => {
		serveSheet(true)
		const { store } = renderSquirt({ scoredMoves: [instance("a", 3)] })

		await screen.findByTestId("seconds-a")
		fireEvent.click(screen.getByLabelText("one second more"))

		expect(store.getState().score.scoredMoves[0].seconds).toBe(4)
		expect(screen.getByTestId("seconds-a")).toHaveTextContent("4 s")
		expect(screen.getByText("80.00")).toBeInTheDocument()
	})

	it("cannot take a mush below zero seconds", async () => {
		serveSheet(true)
		renderSquirt({ scoredMoves: [instance("a", 0)] })

		expect(await screen.findByLabelText("one second less")).toBeDisabled()
	})

	it("cannot take a mush above 60 seconds", async () => {
		serveSheet(true)
		renderSquirt({ scoredMoves: [instance("a", 60)] })

		expect(await screen.findByLabelText("one second more")).toBeDisabled()
		expect(screen.getByLabelText("one second less")).toBeEnabled()
	})

	it("removes a mush on double click and promotes the next, but not on a single click", async () => {
		serveSheet(true)
		const { store } = renderSquirt({
			scoredMoves: [instance("a", 4), instance("b", 2), instance("c", 1)]
		})
		await screen.findByTestId("scored-remove-a")

		fireEvent.click(screen.getByTestId("scored-remove-a"))
		expect(store.getState().score.scoredMoves).toHaveLength(3)

		fireEvent.doubleClick(screen.getByTestId("scored-remove-a"))

		expect(store.getState().score.scoredMoves.map((m) => m.id)).toEqual([
			"b",
			"c"
		])
		expect(screen.queryByText("Not counted")).not.toBeInTheDocument()
	})

	it("offers no remove or second controls on a locked run", async () => {
		serveSheet(true)
		renderSquirt({ scoredMoves: [instance("a", 4)], isRunLocked: true })

		await screen.findByTestId("seconds-a")
		expect(screen.queryByTestId("scored-remove-a")).not.toBeInTheDocument()
		expect(screen.getByLabelText("one second more")).toBeDisabled()
	})
})
