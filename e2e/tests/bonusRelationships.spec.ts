import { expect, test, type APIRequestContext } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { proxyFrontendAPIToBackend } from "./helpers/apiProxy"
import { selectCompetitionAndHeat } from "./helpers/selection"
import { setupTestData, type TestData } from "./helpers/testData"
import { nextUuid7 } from "./helpers/uuid7"

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8000"

interface Relationship {
	kind: "includes" | "excludes"
	bonus_name: string
	related_bonus_name: string
}

const HUGE_INCLUDES_AIR: Relationship = {
	kind: "includes",
	bonus_name: "Huge",
	related_bonus_name: "Air"
}
const CLEAN_EXCLUDES_SUPERCLEAN: Relationship = {
	kind: "excludes",
	bonus_name: "Clean",
	related_bonus_name: "SuperClean"
}

const readRelationships = async (
	request: APIRequestContext,
	sheetId: string
): Promise<Relationship[]> => {
	const response = await request.get(
		`${BACKEND_URL}/scoresheet/${sheetId}/bonusRelationships`
	)
	expect(response.status()).toBe(200)

	return (await response.json()) as Relationship[]
}

test.describe("bonus relationships @api", () => {
	const BONUS_NAMES = ["Air", "Huge", "Clean", "SuperClean"]

	// A fresh scoresheet with one move offering each bonus.
	const createSheet = async (request: APIRequestContext) => {
		const id = randomUUID()
		const created = await request.post(`${BACKEND_URL}/scoresheet/`, {
			data: [{ id, name: `E2E Relationships ${Date.now()} ${id.slice(0, 8)}` }]
		})
		expect(created.status()).toBe(201)
		const moveId = randomUUID()
		const body = (relationships?: Relationship[]) => ({
			moves: [
				{
					id: moveId,
					sheet_id: id,
					name: "Loop",
					fl_score: 80,
					rb_score: 80,
					direction: "S"
				}
			],
			bonuses: BONUS_NAMES.map((name, index) => ({
				id: bonusIds[index],
				sheet_id: id,
				move_id: moveId,
				name,
				score: 10
			})),
			relationships
		})
		const bonusIds = BONUS_NAMES.map(() => randomUUID())
		const save = (relationships?: Relationship[]) =>
			request.post(`${BACKEND_URL}/addUpdateScoresheet/${id}`, {
				data: body(relationships)
			})

		return { id, save }
	}

	test("relationships round trip, with an exclusion stored once", async ({
		request
	}) => {
		const sheet = await createSheet(request)

		const saved = await sheet.save([
			HUGE_INCLUDES_AIR,
			{ kind: "excludes", bonus_name: "SuperClean", related_bonus_name: "Clean" },
			CLEAN_EXCLUDES_SUPERCLEAN
		])

		expect(saved.status(), await saved.text()).toBe(200)
		expect(await readRelationships(request, sheet.id)).toEqual([
			CLEAN_EXCLUDES_SUPERCLEAN,
			HUGE_INCLUDES_AIR
		])
	})

	test("an update without relationships leaves the stored ones alone", async ({
		request
	}) => {
		const sheet = await createSheet(request)
		expect((await sheet.save([HUGE_INCLUDES_AIR])).status()).toBe(200)

		expect((await sheet.save()).status()).toBe(200)

		expect(await readRelationships(request, sheet.id)).toEqual([
			HUGE_INCLUDES_AIR
		])
	})

	for (const [why, relationships, reason] of [
		[
			"an include cycle",
			[HUGE_INCLUDES_AIR, { kind: "includes", bonus_name: "Air", related_bonus_name: "Huge" }],
			"includes itself through a chain of includes"
		],
		[
			"a contradiction",
			[HUGE_INCLUDES_AIR, { kind: "excludes", bonus_name: "Air", related_bonus_name: "Huge" }],
			"which it is mutually exclusive with"
		],
		[
			"an unknown bonus name",
			[{ kind: "includes", bonus_name: "Huge", related_bonus_name: "Heli" }],
			"Heli is not a bonus on this scoresheet"
		]
	] as [string, Relationship[], string][]) {
		test(`${why} is rejected and the stored set is unchanged`, async ({
			request
		}) => {
			const sheet = await createSheet(request)
			expect((await sheet.save([CLEAN_EXCLUDES_SUPERCLEAN])).status()).toBe(
				200
			)

			const rejected = await sheet.save(relationships)

			expect(rejected.status()).toBe(422)
			expect(((await rejected.json()) as { detail: string }).detail).toContain(
				reason
			)
			expect(await readRelationships(request, sheet.id)).toEqual([
				CLEAN_EXCLUDES_SUPERCLEAN
			])
		})
	}

	test("the seeded ICF scoresheet declares Huge includes Air and Clean excludes SuperClean", async ({
		request
	}) => {
		const sheets = await request.get(
			`${BACKEND_URL}/scoresheet/?name____list=icf_2025`
		)
		const [icf] = (await sheets.json()) as { id: string }[]

		expect(await readRelationships(request, icf.id)).toEqual([
			CLEAN_EXCLUDES_SUPERCLEAN,
			HUGE_INCLUDES_AIR
		])
	})
})

test.describe("score submissions with mutually exclusive bonuses @api", () => {
	// icf_2025 is seeded with Clean excludes SuperClean and Huge includes Air.
	const setup = async (request: APIRequestContext) => {
		const data = await setupTestData(request, "icf_2025")
		const [moves, bonuses] = await Promise.all([
			request
				.get(
					`${BACKEND_URL}/availablemoves/?sheet_id____list=${data.scoresheetId}&limit=200`
				)
				.then((r) => r.json() as Promise<{ id: string; name: string }[]>),
			request
				.get(
					`${BACKEND_URL}/availablebonuses/?sheet_id____list=${data.scoresheetId}&limit=500`
				)
				.then(
					(r) =>
						r.json() as Promise<
							{ id: string; move_id: string; name: string }[]
						>
				)
		])
		const move = (name: string) => moves.find((m) => m.name === name)!.id
		const scoredMove = (name: string) => ({
			id: randomUUID(),
			move_id: move(name),
			direction: "L"
		})
		const on = (scored: { id: string; move_id: string }, name: string) => ({
			id: randomUUID(),
			move_id: scored.id,
			bonus_id: bonuses.find(
				(b) => b.move_id === scored.move_id && b.name === name
			)!.id
		})
		const submit = (
			scoredMoves: { id: string; move_id: string; direction: string }[],
			scoredBonuses: { id: string; move_id: string; bonus_id: string }[]
		) =>
			request.post(
				`${BACKEND_URL}/addUpdateAthleteScore/${data.heatId}/${data.athleteId}/0/1?phase_id=${data.phaseId}`,
				{
					data: {
						moves: scoredMoves,
						bonuses: scoredBonuses,
						request_id: nextUuid7()
					}
				}
			)
		const storedBonusIds = async () =>
			(
				(await (
					await request.get(
						`${BACKEND_URL}/getAthleteMovesAndBonuses/${data.heatId}/${data.athleteId}/0?judge_id=1`
					)
				).json()) as { bonuses: { bonus_id: string }[] }
			).bonuses
				.map((b) => b.bonus_id)
				.sort()

		return { scoredMove, on, submit, storedBonusIds }
	}

	test("Clean and SuperClean on one move are rejected and the stored run is unchanged", async ({
		request
	}) => {
		const { scoredMove, on, submit, storedBonusIds } = await setup(request)
		const blunt = scoredMove("Blunt")
		const clean = on(blunt, "Clean")
		expect((await submit([blunt], [clean])).status()).toBe(200)

		const rejected = await submit(
			[blunt],
			[on(blunt, "Clean"), on(blunt, "SuperClean")]
		)

		expect(rejected.status()).toBe(422)
		expect(((await rejected.json()) as { detail: string }).detail).toContain(
			"Clean and SuperClean"
		)
		expect(await storedBonusIds()).toEqual([clean.bonus_id])
	})

	test("Clean and SuperClean on different moves are accepted", async ({
		request
	}) => {
		const { scoredMove, on, submit, storedBonusIds } = await setup(request)
		const blunt = scoredMove("Blunt")
		const backBlunt = scoredMove("Back Blunt")
		const bonuses = [on(blunt, "Clean"), on(backBlunt, "SuperClean")]

		expect((await submit([blunt, backBlunt], bonuses)).status()).toBe(200)

		expect(await storedBonusIds()).toEqual(
			bonuses.map((b) => b.bonus_id).sort()
		)
	})

	test("Huge without the Air it includes is accepted", async ({ request }) => {
		const { scoredMove, on, submit, storedBonusIds } = await setup(request)
		const blunt = scoredMove("Blunt")
		const huge = on(blunt, "Huge")

		expect((await submit([blunt], [huge])).status()).toBe(200)

		expect(await storedBonusIds()).toEqual([huge.bonus_id])
	})
})

test.describe("a scribe scoring related bonuses", () => {
	const scoredBonusNames = async (
		request: APIRequestContext,
		data: TestData
	): Promise<string[]> => {
		const [scored, bonuses] = await Promise.all([
			request.get(
				`${BACKEND_URL}/getAthleteMovesAndBonuses/${data.heatId}/${data.athleteId}/0?judge_id=1`
			),
			request.get(
				`${BACKEND_URL}/availablebonuses/?sheet_id____list=${data.scoresheetId}&limit=500`
			)
		])
		const nameOf = new Map(
			((await bonuses.json()) as { id: string; name: string }[]).map((b) => [
				b.id,
				b.name
			])
		)

		return ((await scored.json()) as { bonuses: { bonus_id: string }[] }).bonuses
			.map((b) => nameOf.get(b.bonus_id) ?? b.bonus_id)
			.sort()
	}

	test("tapping Huge also scores Air, and Clean replaces SuperClean", async ({
		page,
		request
	}) => {
		const data = await setupTestData(request, "icf_2025")
		const moves = (await (
			await request.get(
				`${BACKEND_URL}/availablemoves/?sheet_id____list=${data.scoresheetId}&limit=200`
			)
		).json()) as { id: string; name: string }[]
		const blunt = moves.find((m) => m.name === "Blunt")!.id
		await proxyFrontendAPIToBackend(page)

		await page.goto("/scribe/1")
		await selectCompetitionAndHeat(page, data.competitionName, data.heatName)
		await page.getByTestId(`button-${blunt}-l`).click()
		const bluntRow = page
			.getByTestId("scored-move-list")
			.locator(".MuiPaper-root")
			.filter({ hasText: "Blunt" })
			.first()

		await bluntRow.getByText("H", { exact: true }).click()
		await expect
			.poll(() => scoredBonusNames(request, data))
			.toEqual(["Air", "Huge"])

		await bluntRow.getByText("SC", { exact: true }).click()
		await bluntRow.getByText("C", { exact: true }).click()
		await expect
			.poll(() => scoredBonusNames(request, data))
			.toEqual(["Air", "Clean", "Huge"])
		const chip = (label: string) =>
			bluntRow.getByRole("button", { name: label, exact: true })
		await expect(chip("C")).toHaveClass(/MuiChip-colorPrimary/)
		await expect(chip("SC")).not.toHaveClass(/MuiChip-colorPrimary/)
		await expect(chip("A")).toHaveClass(/MuiChip-colorPrimary/)
	})
})
