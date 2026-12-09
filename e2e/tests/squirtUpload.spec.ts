import { expect, test } from "@playwright/test"

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8000"
const SQUIRT_SHEET = "icf_squirt_2026"

test.describe("creating a competition from an upload", () => {
	test("every phase gets the chosen squirt scoresheet", async ({
		request
	}) => {
		const competitionName = `E2E Squirt Upload ${Date.now()}`
		const csv = [
			"first_name,last_name,bib,Event,Heat",
			"Jo,Rivera,1,Squirt Open,1",
			"Sam,Lee,2,Squirt Junior,1"
		].join("\n")

		const upload = await request.post(
			`${BACKEND_URL}/competition_management/upload`,
			{
				multipart: {
					competition_name: competitionName,
					scoresheet_name: SQUIRT_SHEET,
					number_of_runs: "2",
					number_of_runs_for_score: "1",
					number_of_judges: "3",
					random_heats: "false",
					number_of_random_heats: "0",
					file: {
						name: "competitors.csv",
						mimeType: "text/csv",
						buffer: Buffer.from(csv)
					}
				}
			}
		)
		expect(upload.status()).toBe(201)

		const sheets = await request.get(
			`${BACKEND_URL}/scoresheet/?name____list=${SQUIRT_SHEET}`
		)
		const [squirtSheet] = (await sheets.json()) as { id: string }[]
		const competitions = await request.get(
			`${BACKEND_URL}/competition/?name____list=${encodeURIComponent(competitionName)}`
		)
		const [competition] = (await competitions.json()) as { id: string }[]
		const heats = await request.get(
			`${BACKEND_URL}/heat/?competition_id____list=${competition.id}`
		)
		const [heat] = (await heats.json()) as { id: string }[]
		const phases = await request.get(
			`${BACKEND_URL}/getHeatInfo/${heat.id}/phase`
		)
		expect(phases.status(), await phases.text()).toBe(200)
		const phaseSheets = (
			(await phases.json()) as { scoresheet: string }[]
		).map((p) => p.scoresheet)

		expect(phaseSheets).toHaveLength(2)
		expect(phaseSheets).toEqual([squirtSheet.id, squirtSheet.id])
	})
})
