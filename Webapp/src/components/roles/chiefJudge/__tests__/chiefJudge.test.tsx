import { configureStore } from "@reduxjs/toolkit"
import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { delay, http, HttpResponse } from "msw"
import { Profiler } from "react"
import toast from "react-hot-toast"
import { server } from "../../../../mocks/server"
import { socketHub } from "../../../../mocks/socketHub"
import {
	competitionInitialState,
	competitionsReducer,
	updateSelectedHeat,
	updateSelectedPhase
} from "../../../../redux/atoms/competitions"
import {
	scoringInitialState,
	scoringReducer,
	updateRun
} from "../../../../redux/atoms/scoring"
import { aemsApi } from "../../../../redux/services/aemsApi"
import ChiefJudge from "../chiefJudge"
import {
	renderWithProviders,
	waitForQueriesToSettle
} from "../../../../testUtils"

jest.mock("../WebSocketConnections")

const competitionsWithHeat: typeof competitionInitialState = {
	...competitionInitialState,
	selectedPhase: "phase-1",
	selectedHeat: "heat-1",
	numberOfRuns: 2,
	selectedEvent: "event-1",
	selectedCompetition: "1"
}

const makeStore = (competitions: typeof competitionInitialState) =>
	configureStore({
		reducer: {
			[aemsApi.reducerPath]: aemsApi.reducer,
			competitions: competitionsReducer,
			score: scoringReducer
		},
		middleware: (getDefaultMiddleware) =>
			getDefaultMiddleware({
				serializableCheck: false
			}).concat(aemsApi.middleware),
		preloadedState: {
			competitions,
			score: { ...scoringInitialState, selectedRun: 1 }
		}
	})

const createTestStore = () => makeStore(competitionInitialState)

const runStatusResponse = (overrides: Record<string, unknown>) =>
	server.use(
		http.get("/api/run_status/", () =>
			HttpResponse.json([
				{
					id: "status-1",
					heat_id: "heat-1",
					run_number: 1,
					phase_id: "phase-1",
					athlete_id: "athlete-1",
					locked: false,
					did_not_start: false,
					...overrides
				}
			])
		)
	)

const serveCartwheelHeat = ({
	squirt = false,
	numberOfJudges = 2
}: { squirt?: boolean; numberOfJudges?: number } = {}) =>
	server.use(
		http.get("/api/availablemoves", () =>
			HttpResponse.json([
				{
					id: "test-move-1",
					name: "Cartwheel",
					fl_score: 10,
					rb_score: 20,
					direction: "LR",
					sheet_id: "sheet-1"
				}
			])
		),
		http.get("/api/scoresheet", () =>
			HttpResponse.json([
				{
					id: "sheet-1",
					name: squirt ? "Squirt" : "Surface",
					uses_mystery_multiplier: squirt
				}
			])
		),
		http.get("/api/getHeatInfo/:heatId/phase", () =>
			HttpResponse.json([
				{
					id: "phase-1",
					event_id: "event-1",
					name: "Final",
					number_of_runs: 2,
					number_of_runs_for_score: 2,
					number_of_judges: numberOfJudges,
					scoresheet: "sheet-1"
				}
			])
		)
	)

const recordedMove = (judge: number, direction: string) => ({
	id: `m-j${judge}`,
	move_id: "test-move-1",
	heat_id: "heat-1",
	run_number: 1,
	phase_id: "phase-1",
	judge_id: String(judge),
	athlete_id: "athlete-1",
	direction
})

const currentScores = (
	judge: number,
	direction: string,
	depths: Record<string, number> = {}
) => ({
	heat_id: "heat-1",
	athlete_id: "athlete-1",
	run_number: 1,
	phase_id: "phase-1",
	judge_id: judge,
	movesAndBonuses: {
		moves: [recordedMove(judge, direction)],
		bonuses: [],
		mystery_multipliers: depths
	}
})

const emitCurrentScores = (payload: ReturnType<typeof currentScores>) =>
	socketHub.emit("current_scores", "current_scores", payload)

const renderLiveChiefJudge = async () => {
	renderWithProviders(<ChiefJudge />, {
		store: makeStore(competitionsWithHeat)
	})
	await screen.findByTestId("chief-judge-page")
	await waitFor(() =>
		expect(socketHub.openCount("current_scores")).toBeGreaterThan(0)
	)
}

describe("ChiefJudge", () => {
	// The lock-run button is gated on this build-time flag. Scope it to this
	// file — process.env is shared across a Jest worker with no auto-reset.
	const originalShowLockRun = process.env.NEXT_PUBLIC_SHOW_LOCK_RUN
	beforeAll(() => {
		process.env.NEXT_PUBLIC_SHOW_LOCK_RUN = "true"
	})
	afterAll(() => {
		if (originalShowLockRun === undefined) {
			delete process.env.NEXT_PUBLIC_SHOW_LOCK_RUN
		} else {
			process.env.NEXT_PUBLIC_SHOW_LOCK_RUN = originalShowLockRun
		}
	})

	let store: ReturnType<typeof createTestStore>

	beforeEach(() => {
		store = createTestStore()
		socketHub.reset()
		// getHeatInfo, getHeatInfo/:id/phase, getAthleteMovesAndBonuses and
		// run_status/ are all covered by the global handlers in src/mocks.
	})

	it("should render selector display when no heat is selected", async () => {
		renderWithProviders(<ChiefJudge />, { store })

		// Should show loading skeleton first
		expect(screen.getByTestId("loading-skeleton")).toBeInTheDocument()

		// Should show selector display after loading
		expect(screen.queryByTestId("chief-judge-page")).not.toBeInTheDocument()
		await screen.findByText("Select Competition")
	})

	it("shows DNS once the server reports the run did not start", async () => {
		runStatusResponse({ did_not_start: true })

		renderWithProviders(<ChiefJudge />, {
			store: makeStore(competitionsWithHeat)
		})

		await screen.findByTestId("chief-judge-page")

		await waitFor(() =>
			expect(screen.getByTestId("final-score-value")).toHaveTextContent(
				"DNS"
			)
		)
		expect(screen.getByTestId("dns-button")).toHaveTextContent("Unset DNS")
	})

	it("refuses to set DNS while the run is locked", async () => {
		runStatusResponse({ locked: true })

		renderWithProviders(<ChiefJudge />, {
			store: makeStore(competitionsWithHeat)
		})

		await screen.findByTestId("chief-judge-page")
		await waitFor(() =>
			expect(screen.getByTestId("dns-button")).toHaveTextContent(
				"SET DNS"
			)
		)

		await waitFor(() =>
			expect(socketHub.openCount("run_status")).toBeGreaterThan(0)
		)
		await userEvent.click(screen.getByTestId("dns-button"))

		// The operator is told why, with the run still not marked DNS.
		expect(screen.getByTestId("dns-button")).toHaveTextContent("SET DNS")
		expect(toast.error).toHaveBeenCalledWith(
			"Please unlock run before setting DNS"
		)
		// The guard blocks the write entirely — no run_status was sent.
		// Checked last so any stray async emit has had maximum time to appear.
		expect(socketHub.emittedOn("run_status")).toHaveLength(0)
	})

	it("shows the mean of the judges' scores and keeps each judge's moves separate", async () => {
		serveCartwheelHeat()

		await renderLiveChiefJudge()

		// Judge 1 scores a front-left move worth 10; judge 2 has nothing.
		act(() => emitCurrentScores(currentScores(1, "L")))
		await waitFor(() =>
			expect(screen.getByTestId("final-score-value")).toHaveTextContent(
				"5.00"
			)
		)

		// Judge 2 scores a right-back move worth 20 → mean of 10 and 20.
		act(() => emitCurrentScores(currentScores(2, "R")))
		await waitFor(() =>
			expect(screen.getByTestId("final-score-value")).toHaveTextContent(
				"15.00"
			)
		)

		// Judge 1 re-scores: the new move replaces the old, it is not added on top.
		act(() => emitCurrentScores(currentScores(1, "R")))
		await waitFor(() =>
			expect(screen.getByTestId("final-score-value")).toHaveTextContent(
				"20.00"
			)
		)
		expect(screen.getAllByText("Cartwheel")).toHaveLength(2)
	})

	it("shows each judge's recorded depth beside their multiplied total", async () => {
		serveCartwheelHeat({ squirt: true })
		await renderLiveChiefJudge()

		// Judge 1 scores a move worth 10 at depth 1.4; judge 2 one worth 20 at 1.8.
		act(() => {
			emitCurrentScores(currentScores(1, "L", { 1: 1.4 }))
			emitCurrentScores(currentScores(2, "R", { 2: 1.8 }))
		})

		expect(await screen.findByText("10 × 1.4")).toBeInTheDocument()
		expect(screen.getByText("20 × 1.8")).toBeInTheDocument()
		await waitFor(() =>
			expect(screen.getByTestId("final-score-value")).toHaveTextContent(
				"25.00"
			)
		)
	})

	it("shows depths and multiplied totals already recorded when the screen opens", async () => {
		serveCartwheelHeat({ squirt: true })
		server.use(
			http.get(
				"/api/getAthleteMovesAndBonuses/:heatId/:athleteId/:runNumber",
				() =>
					HttpResponse.json({
						moves: [recordedMove(1, "L"), recordedMove(2, "R")],
						bonuses: [],
						mystery_multipliers: { 1: 1.4, 2: 1.8 }
					})
			)
		)

		renderWithProviders(<ChiefJudge />, {
			store: makeStore(competitionsWithHeat)
		})

		expect(await screen.findByText("10 × 1.4")).toBeInTheDocument()
		expect(screen.getByText("20 × 1.8")).toBeInTheDocument()
		await waitFor(() =>
			expect(screen.getByTestId("final-score-value")).toHaveTextContent(
				"25.00"
			)
		)
	})

	it("drops a judge's depth when they clear it", async () => {
		serveCartwheelHeat({ squirt: true, numberOfJudges: 1 })
		const send = (depths: Record<string, number>) =>
			act(() => emitCurrentScores(currentScores(1, "L", depths)))
		await renderLiveChiefJudge()

		send({ 1: 1.6 })
		expect(await screen.findByText("10 × 1.6")).toBeInTheDocument()

		send({})
		expect(await screen.findByText("10 × 1.0")).toBeInTheDocument()
		await waitFor(() =>
			expect(screen.getByTestId("final-score-value")).toHaveTextContent(
				"10.00"
			)
		)
	})

	it("stops re-rendering when the paddler has no scoresheet to score against", async () => {
		server.use(
			http.get("/api/getHeatInfo/:heatId", () =>
				HttpResponse.json([
					{
						athlete_heat_id: "ah-1",
						heat_id: "heat-1",
						athlete_id: "athlete-1",
						phase_id: "phase-1",
						number_of_runs: 3,
						number_of_runs_for_score: 2,
						scoresheet: "",
						first_name: "John",
						last_name: "Smith",
						affiliation: "GBR",
						bib: "42",
						event_name: "Test Event"
					}
				])
			)
		)
		// A render loop shows nothing on screen but pins the chief judge
		// tablet's CPU, so commits are the only observable symptom.
		let commits = 0
		const countCommit = () => {
			commits += 1
		}

		store = makeStore(competitionsWithHeat)
		renderWithProviders(
			<Profiler id="chief-judge" onRender={countCommit}>
				<ChiefJudge />
			</Profiler>,
			{ store }
		)
		await waitFor(() =>
			expect(socketHub.openCount("current_scores")).toBeGreaterThan(0)
		)
		await waitForQueriesToSettle(store)
		// Plain timers, not act(): act() flushes effects until none remain,
		// so a loop would hang the suite instead of failing this test.
		// Settled once a 100 ms window passes with no commit. Late query
		// responses under load only delay that; a render loop never gets
		// there and exhausts the windows.
		let settled = false
		for (let attempt = 0; attempt < 20 && !settled; attempt += 1) {
			const before = commits
			await new Promise((resolve) => setTimeout(resolve, 100))
			settled = commits === before
		}

		expect(settled).toBe(true)
	})

	it("only shows the run locked once the server confirms it, not on click", async () => {
		renderWithProviders(<ChiefJudge />, {
			store: makeStore(competitionsWithHeat)
		})

		await screen.findByTestId("chief-judge-page")
		await waitFor(() =>
			expect(screen.getByTestId("lock-run-button")).toHaveTextContent(
				"Lock Run"
			)
		)
		await waitFor(() =>
			expect(socketHub.openCount("run_status")).toBeGreaterThan(0)
		)

		await userEvent.click(screen.getByTestId("lock-run-button"))

		// The button does not flip optimistically.
		expect(screen.getByTestId("lock-run-button")).toHaveTextContent(
			"Lock Run"
		)

		// The click sent a lock request for this run to the server.
		await waitFor(() =>
			expect(socketHub.emittedOn("run_status")).toContainEqual([
				"run_status",
				expect.objectContaining({
					locked: true,
					did_not_start: false,
					heat_id: "heat-1",
					athlete_id: "athlete-1",
					run_number: 1
				})
			])
		)

		// The server broadcasts the confirmed lock back to every subscriber.
		act(() => {
			socketHub.emit("run_status", "run_status", {
				id: "status-1",
				heat_id: "heat-1",
				run_number: 1,
				phase_id: "phase-1",
				athlete_id: "athlete-1",
				locked: true,
				did_not_start: false
			})
		})

		await waitFor(() =>
			expect(screen.getByTestId("lock-run-button")).toHaveTextContent(
				"Unlock Run"
			)
		)
	})

	it("should show loading skeleton before showing the page", async () => {
		renderWithProviders(<ChiefJudge />, {
			store: makeStore(competitionsWithHeat)
		})

		// First check that loading skeleton is shown
		expect(screen.getByTestId("loading-skeleton")).toBeInTheDocument()

		// Then verify it's replaced by the page content
		await screen.findByTestId("chief-judge-page")
		await waitFor(() => {
			expect(
				screen.queryByTestId("loading-skeleton")
			).not.toBeInTheDocument()
		})
	})

	it("should show initial score as 0.00 when heat is selected", async () => {
		renderWithProviders(<ChiefJudge />, {
			store: makeStore(competitionsWithHeat)
		})

		// Wait for loading to finish
		await screen.findByTestId("chief-judge-page")

		// Check that final score shows 0.00
		const finalScore = screen.getByTestId("final-score-value")
		expect(finalScore).toHaveTextContent("0.00")
	})

	it("should show all controls when heat is selected", async () => {
		renderWithProviders(<ChiefJudge />, {
			store: makeStore(competitionsWithHeat)
		})

		// Wait for loading to finish
		await screen.findByTestId("chief-judge-page")

		// Check for main controls
		expect(screen.getByTestId("final-score")).toBeInTheDocument()
		expect(screen.getByTestId("dns-button")).toBeInTheDocument()
		expect(screen.getByTestId("lock-run-button")).toBeInTheDocument()
		expect(screen.getByTestId("heat-list-button")).toBeInTheDocument()
		expect(screen.getByTestId("heat-scores-button")).toBeInTheDocument()

		// Check initial button states
		expect(screen.getByTestId("dns-button")).toHaveTextContent("SET DNS")
		expect(screen.getByTestId("lock-run-button")).toHaveTextContent(
			"Lock Run"
		)
	})
	it("should show does not show lock and dns controls when changeRunStatus is false", async () => {
		renderWithProviders(<ChiefJudge changeRunStatus={false} />, {
			store: makeStore(competitionsWithHeat)
		})

		// Wait for loading to finish
		await screen.findByTestId("chief-judge-page")

		// Check for main controls
		expect(screen.getByTestId("final-score")).toBeInTheDocument()
		expect(screen.queryByTestId("dns-button")).not.toBeInTheDocument()
		expect(screen.queryByTestId("lock-run-button")).not.toBeInTheDocument()
		expect(screen.getByTestId("heat-list-button")).toBeInTheDocument()
		expect(screen.getByTestId("heat-scores-button")).toBeInTheDocument()
	})
})

describe("ChiefJudge position publishing", () => {
	const athleteRow = (id: string, lastName: string) => ({
		athlete_heat_id: `ah-${id}`,
		heat_id: "heat-1",
		athlete_id: id,
		phase_id: "phase-1",
		number_of_runs: 3,
		number_of_runs_for_score: 2,
		scoresheet: "sheet-1",
		first_name: "Test",
		last_name: lastName,
		affiliation: "GBR",
		bib: "1",
		event_name: "Test Event"
	})

	const positionsSent = () =>
		socketHub
			.emittedOn("chief_judge_selection")
			.filter(([event]) => event === "chief_judge_selection")
			.map(([, position]) => position)

	beforeEach(() => {
		socketHub.reset()
		server.use(
			http.get("/api/getHeatInfo/:heatId", () =>
				HttpResponse.json([
					athleteRow("athlete-1", "Smith"),
					athleteRow("athlete-2", "Jones")
				])
			)
		)
	})

	const mountChiefJudge = (changeRunStatus = true) => {
		const store = makeStore(competitionsWithHeat)
		renderWithProviders(<ChiefJudge changeRunStatus={changeRunStatus} />, {
			store
		})

		return store
	}

	it("publishes the athlete's affiliation so displays can show it", async () => {
		mountChiefJudge()

		await waitFor(() =>
			expect(positionsSent()).toContainEqual(
				expect.objectContaining({
					athlete: expect.objectContaining({
						id: "athlete-1",
						affiliation: "GBR"
					})
				})
			)
		)
	})

	it("publishes the next paddler when the chief judge steps forward", async () => {
		mountChiefJudge()
		await waitFor(() =>
			expect(positionsSent()).toContainEqual(
				expect.objectContaining({
					competitionId: "1",
					heatId: "heat-1",
					runNumber: 1,
					athlete: expect.objectContaining({ id: "athlete-1" })
				})
			)
		)

		await userEvent.click(screen.getByTestId("button-next-paddler"))

		await waitFor(() =>
			expect(positionsSent().at(-1)).toEqual(
				expect.objectContaining({
					athlete: expect.objectContaining({
						id: "athlete-2",
						last_name: "Jones"
					})
				})
			)
		)
	})

	it("never pairs a new heat with the previous heat's paddler while it loads", async () => {
		server.use(
			http.get("/api/getHeatInfo/:heatId", async ({ params }) => {
				if (params.heatId === "heat-2") {
					await delay(200)

					return HttpResponse.json([athleteRow("athlete-3", "Brown")])
				}

				return HttpResponse.json([athleteRow("athlete-1", "Smith")])
			})
		)
		const store = mountChiefJudge()
		await waitFor(() => expect(positionsSent().length).toBeGreaterThan(0))

		act(() => {
			store.dispatch(updateSelectedHeat("heat-2"))
		})

		await waitFor(() =>
			expect(positionsSent().at(-1)).toEqual(
				expect.objectContaining({
					heatId: "heat-2",
					athlete: expect.objectContaining({ id: "athlete-3" })
				})
			)
		)
		expect(positionsSent()).not.toContainEqual(
			expect.objectContaining({
				heatId: "heat-2",
				athlete: expect.objectContaining({ id: "athlete-1" })
			})
		)
	})

	it("publishes the new run, but nothing for a phase-only change", async () => {
		const store = mountChiefJudge()
		await waitFor(() => expect(positionsSent().length).toBeGreaterThan(0))

		act(() => {
			store.dispatch(updateRun(2))
		})
		await waitFor(() =>
			expect(positionsSent().at(-1)).toEqual(
				expect.objectContaining({ runNumber: 2 })
			)
		)

		const sentBeforePhaseChange = positionsSent().length
		act(() => {
			store.dispatch(updateSelectedPhase("phase-2"))
		})
		// Give a stray emit time to appear before asserting there was none.
		await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
		expect(positionsSent()).toHaveLength(sentBeforePhaseChange)
	})

	it("re-sends its position when a display asks for it", async () => {
		mountChiefJudge()
		await waitFor(() =>
			expect(
				socketHub.openCount("chief_judge_selection")
			).toBeGreaterThan(0)
		)
		await waitFor(() => expect(positionsSent().length).toBeGreaterThan(0))
		const sentBeforeRequest = positionsSent().length

		act(() => {
			socketHub.emit(
				"chief_judge_selection",
				"request_chief_judge_selection"
			)
		})

		await waitFor(() =>
			expect(positionsSent().length).toBeGreaterThan(sentBeforeRequest)
		)
		expect(positionsSent().at(-1)).toEqual(
			expect.objectContaining({
				athlete: expect.objectContaining({ id: "athlete-1" })
			})
		)
	})

	it("re-sends its position when its own socket reconnects, in case a display's request was lost", async () => {
		mountChiefJudge()
		await waitFor(() => expect(positionsSent().length).toBeGreaterThan(0))
		const sentBeforeReconnect = positionsSent().length

		act(() => {
			socketHub.emit("chief_judge_selection", "connect")
		})

		await waitFor(() =>
			expect(positionsSent().length).toBeGreaterThan(sentBeforeReconnect)
		)
	})

	it("publishes nothing from the read-only commentator view", async () => {
		mountChiefJudge(false)
		await screen.findByTestId("chief-judge-page")
		await screen.findByText("SMITH")

		expect(socketHub.openCount("chief_judge_selection")).toBe(0)
	})
})
