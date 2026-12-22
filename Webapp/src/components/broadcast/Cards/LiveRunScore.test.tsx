import { act, screen, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import { server } from "../../../mocks/server"
import { socketHub } from "../../../mocks/socketHub"
import { renderWithProviders } from "../../../testUtils"
import { defaultOverlayControllerState } from "../../Interfaces"
import { SubscribedFinalScore } from "./LiveRunScore"

jest.mock("../../roles/chiefJudge/WebSocketConnections")

const overlayControlState = {
	...defaultOverlayControllerState,
	selectedHeat: "heat-1",
	selectedRun: 1,
	selectedAthlete: {
		id: "athlete-1",
		first_name: "Jo",
		last_name: "Rivera",
		bib: "42",
		scoresheet: "sheet-1"
	}
}

describe("the live run score overlay", () => {
	beforeEach(() => {
		socketHub.reset()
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
			http.get("/api/getHeatInfo/:heatId/phase", () =>
				HttpResponse.json([
					{
						id: "phase-1",
						event_id: "event-1",
						name: "Final",
						number_of_runs: 2,
						number_of_runs_for_score: 2,
						number_of_judges: 1,
						scoresheet: "sheet-1"
					}
				])
			)
		)
	})

	it("shows the multiplied total when a judge's streamed moves carry a depth", async () => {
		renderWithProviders(
			<SubscribedFinalScore overlayControlState={overlayControlState} />
		)
		await waitFor(() =>
			expect(socketHub.openCount("current_scores")).toBeGreaterThan(0)
		)

		act(() => {
			socketHub.emit("current_scores", "current_scores", {
				heat_id: "heat-1",
				athlete_id: "athlete-1",
				run_number: 1,
				phase_id: "phase-1",
				judge_id: 1,
				movesAndBonuses: {
					moves: [
						{
							id: "m-1",
							move_id: "test-move-1",
							heat_id: "heat-1",
							run_number: 1,
							phase_id: "phase-1",
							judge_id: "1",
							athlete_id: "athlete-1",
							direction: "L"
						}
					],
					bonuses: [],
					mystery_multipliers: { 1: 1.6 }
				}
			})
		})

		await waitFor(() =>
			expect(screen.getByTestId("final-score-value")).toHaveTextContent(
				"16.00"
			)
		)
	})
})
