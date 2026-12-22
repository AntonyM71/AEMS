import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { BACKEND_URL, proxyFrontendAPIToBackend } from "./helpers/apiProxy"
import { selectCompetitionAndHeat } from "./helpers/selection"
import { setupTestData } from "./helpers/testData"

test("the arena follows the chief judge, including after a reload", async ({
	browser,
	request
}) => {
	const { competitionName, heatName, heatId, phaseId } =
		await setupTestData(request)
	const secondSurname = `Follow${Date.now()}`
	const secondAthleteId = randomUUID()
	expect(
		(
			await request.post(`${BACKEND_URL}/athlete/`, {
				data: [
					{
						id: secondAthleteId,
						first_name: "Second",
						last_name: secondSurname,
						bib: "2"
					}
				]
			})
		).status()
	).toBe(201)
	expect(
		(
			await request.post(`${BACKEND_URL}/athleteheat/`, {
				data: [
					{
						id: randomUUID(),
						athlete_id: secondAthleteId,
						heat_id: heatId,
						phase_id: phaseId
					}
				]
			})
		).status()
	).toBe(201)

	const context = await browser.newContext()
	try {
		const [controller, chiefJudge, arena] = await Promise.all([
			context.newPage(),
			context.newPage(),
			context.newPage()
		])
		await Promise.all(
			[controller, chiefJudge, arena].map(proxyFrontendAPIToBackend)
		)

		await controller.goto("/Broadcast/Controller")
		await controller
			.getByRole("button", { name: "Follow chief judge" })
			.click()

		await chiefJudge.goto("/ChiefJudge")
		await selectCompetitionAndHeat(chiefJudge, competitionName, heatName)
		await expect(chiefJudge.getByTestId("chief-judge-page")).toBeVisible({
			timeout: 20000
		})

		await arena.goto("/Arena")

		// Step the chief judge onto the second athlete, whichever position
		// the heat lists it in.
		const paddlerName = chiefJudge.getByTestId("display-paddler-name")
		if (!(await paddlerName.innerText()).includes(secondSurname.toUpperCase())) {
			await chiefJudge.getByTestId("button-next-paddler").click()
		}
		await expect(paddlerName).toContainText(secondSurname.toUpperCase())

		await expect(arena.getByText(secondSurname.toUpperCase())).toBeVisible({
			timeout: 15000
		})

		await arena.reload()
		await expect(arena.getByText(secondSurname.toUpperCase())).toBeVisible({
			timeout: 15000
		})
	} finally {
		await context.close()
	}
})
