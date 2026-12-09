import { expect, type APIRequestContext } from "@playwright/test"
import { randomUUID } from "node:crypto"

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8000"

export interface TestData {
	competitionName: string
	heatName: string
	heatId: string
	athleteId: string
	phaseId: string
	scoresheetId: string
	eventId: string
	athleteHeatId: string
	competitionId: string
}

/**
 * Creates a competition -> event -> phase (seeded icf_2025 scoresheet) ->
 * athlete -> heat -> athlete-heat, named uniquely so concurrent calls don't collide.
 */
export async function setupTestData(
	request: APIRequestContext,
	scoresheetName = "icf_2025"
): Promise<TestData> {
	const competitionId = randomUUID()
	const uniqueSuffix = `${Date.now()} ${randomUUID().slice(0, 8)}`
	const competitionName = `E2E WS Competition ${uniqueSuffix}`

	const compResponse = await request.post(`${BACKEND_URL}/competition/`, {
		data: [{ id: competitionId, name: competitionName }]
	})
	expect(compResponse.status()).toBe(201)

	// Use a seeded scoresheet (icf_2025 unless named; pre-loaded by the CI seed
	// step via `python -m scripts.seed_scoresheets`) so available moves exist
	// without additional setup.
	const scoresheetResponse = await request.get(
		`${BACKEND_URL}/scoresheet/?name____list=${scoresheetName}`
	)
	expect(scoresheetResponse.status()).toBe(200)
	const scoresheets = (await scoresheetResponse.json()) as Array<{ id: string }>
	expect(scoresheets.length).toBeGreaterThan(0)
	const scoresheetId = scoresheets[0].id

	const eventId = randomUUID()
	const eventResponse = await request.post(`${BACKEND_URL}/event/`, {
		data: [{ id: eventId, competition_id: competitionId, name: "E2E Event" }]
	})
	expect(eventResponse.status()).toBe(201)

	const phaseId = randomUUID()
	const phaseResponse = await request.post(`${BACKEND_URL}/phase/`, {
		data: [
			{
				id: phaseId,
				event_id: eventId,
				name: "E2E Phase",
				number_of_runs: 1,
				number_of_runs_for_score: 1,
				number_of_judges: 1,
				scoresheet: scoresheetId
			}
		]
	})
	expect(phaseResponse.status()).toBe(201)

	const athleteId = randomUUID()
	const athleteResponse = await request.post(`${BACKEND_URL}/athlete/`, {
		data: [
			{
				id: athleteId,
				first_name: "Test",
				last_name: "Athlete",
				bib: "1"
			}
		]
	})
	expect(athleteResponse.status()).toBe(201)

	const heatId = randomUUID()
	const heatName = `E2E Heat ${uniqueSuffix}`
	const heatResponse = await request.post(`${BACKEND_URL}/heat/`, {
		data: [{ id: heatId, competition_id: competitionId, name: heatName }]
	})
	expect(heatResponse.status()).toBe(201)

	const athleteHeatId = randomUUID()
	const athleteHeatResponse = await request.post(
		`${BACKEND_URL}/athleteheat/`,
		{
			data: [{ id: athleteHeatId, athlete_id: athleteId, heat_id: heatId, phase_id: phaseId }]
		}
	)
	expect(athleteHeatResponse.status()).toBe(201)

	return {
		competitionName,
		heatName,
		heatId,
		athleteId,
		phaseId,
		scoresheetId,
		eventId,
		athleteHeatId,
		competitionId
	}
}
