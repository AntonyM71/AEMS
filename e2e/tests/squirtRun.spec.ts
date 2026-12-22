import { expect, test, type APIRequestContext } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { proxyFrontendAPIToBackend } from "./helpers/apiProxy"
import { setRunStatusOnce } from "./helpers/runStatus"
import { selectCompetitionAndHeat } from "./helpers/selection"
import { setupTestData, type TestData } from "./helpers/testData"
import { nextUuid7 } from "./helpers/uuid7"

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8000"
const SQUIRT_SHEET = "icf_squirt_2026"
const JUDGE_ID = "1"
const RUN_NUMBER = 0

interface SheetItem {
	id: string
	name: string
	move_id?: string
}

const sheetMoves = async (request: APIRequestContext, sheetId: string) => {
	const response = await request.get(
		`${BACKEND_URL}/availablemoves/?sheet_id____list=${sheetId}&limit=200`
	)
	expect(response.status()).toBe(200)
	const moves = (await response.json()) as SheetItem[]

	return (name: string) => {
		const move = moves.find((m) => m.name === name)
		expect(move, `move ${name} on the squirt sheet`).toBeDefined()

		return move!.id
	}
}

const sheetBonuses = async (request: APIRequestContext, sheetId: string) => {
	const response = await request.get(
		`${BACKEND_URL}/availablebonuses/?sheet_id____list=${sheetId}&limit=500`
	)
	expect(response.status()).toBe(200)
	const bonuses = (await response.json()) as SheetItem[]

	return (moveId: string, name: string) => {
		const bonus = bonuses.find((b) => b.move_id === moveId && b.name === name)
		expect(bonus, `bonus ${name}`).toBeDefined()

		return bonus!.id
	}
}

const submit = async (
	request: APIRequestContext,
	data: TestData,
	body: {
		moves: Record<string, unknown>[]
		bonuses?: Record<string, unknown>[]
		mystery_multiplier?: number | null
	},
	judgeId = JUDGE_ID
) => {
	const response = await request.post(
		`${BACKEND_URL}/addUpdateAthleteScore/${data.heatId}/${data.athleteId}/${RUN_NUMBER}/${judgeId}?phase_id=${data.phaseId}`,
		{ data: { bonuses: [], request_id: nextUuid7(), ...body } }
	)

	return response
}

const heatRunScore = async (request: APIRequestContext, data: TestData) => {
	const response = await request.get(
		`${BACKEND_URL}/getHeatScores/${data.heatId}`
	)
	expect(response.status()).toBe(200)
	const body = (await response.json()) as {
		scores: {
			run_scores: {
				mean_run_score: number
				highest_scoring_move: number
				judge_scores: { judge_id: string; mystery_multiplier: number }[]
			}[]
			highest_scoring_move: number
		}[]
	}

	return body.scores[0]
}

test.describe("squirt scoring", () => {
	// Split Wheel 50 with Super Clean and Heli (50 each) = 150, and two mush
	// holds of 3 s and 2 s at 20 per second = 60 + 40. The judge saw the
	// paddler chest deep (1.6), so the run is (150 + 100) x 1.6 = 400. Clean
	// is left off: it and Super Clean are mutually exclusive.
	test("a judge's depth multiplies their total, and the multiplied score reaches heat and phase results", async ({
		request
	}) => {
		const data = await setupTestData(request, SQUIRT_SHEET)
		const moveId = await sheetMoves(request, data.scoresheetId)
		const bonusId = await sheetBonuses(request, data.scoresheetId)
		const splitWheel = moveId("Split Wheel")
		const mush = moveId("Mystery/Mush")
		const [swScored, mushA, mushB] = [randomUUID(), randomUUID(), randomUUID()]

		const response = await submit(request, data, {
			moves: [
				{ id: swScored, move_id: splitWheel, direction: "L" },
				{ id: mushA, move_id: mush, direction: "T", seconds: 3 },
				{ id: mushB, move_id: mush, direction: "T", seconds: 2 }
			],
			bonuses: ["SuperClean", "Heli"].map((name) => ({
				id: randomUUID(),
				move_id: swScored,
				bonus_id: bonusId(splitWheel, name)
			})),
			mystery_multiplier: 1.6
		})
		expect(response.status()).toBe(200)

		const readBack = await request.get(
			`${BACKEND_URL}/getAthleteMovesAndBonuses/${data.heatId}/${data.athleteId}/${RUN_NUMBER}?judge_id=${JUDGE_ID}`
		)
		const stored = (await readBack.json()) as {
			moves: { seconds: number | null; direction: string }[]
			mystery_multipliers: Record<string, number>
		}
		expect(stored.mystery_multipliers).toEqual({ [JUDGE_ID]: 1.6 })
		expect(
			stored.moves
				.filter((m) => m.direction === "T")
				.map((m) => m.seconds)
				.sort()
		).toEqual([2, 3])

		const heat = await heatRunScore(request, data)
		expect(heat.run_scores[0].mean_run_score).toBe(400)
		expect(heat.run_scores[0].judge_scores[0].mystery_multiplier).toBe(1.6)
		// Unmultiplied: the Split Wheel's 150 outranks either mush.
		expect(heat.highest_scoring_move).toBe(150)

		const phase = await request.get(
			`${BACKEND_URL}/getPhaseScores/${data.phaseId}`
		)
		expect(phase.status()).toBe(200)
		const phaseBody = (await phase.json()) as {
			scores: { total_score: number; ranking: number }[]
		}
		expect(phaseBody.scores[0]).toMatchObject({ total_score: 400, ranking: 1 })
	})

	test("clearing the depth drops the multiplier from the next result", async ({
		request
	}) => {
		const data = await setupTestData(request, SQUIRT_SHEET)
		const moveId = await sheetMoves(request, data.scoresheetId)
		const spin = { id: randomUUID(), move_id: moveId("Cartwheel"), direction: "L" }

		await submit(request, data, { moves: [spin], mystery_multiplier: 2 })
		expect((await heatRunScore(request, data)).run_scores[0].mean_run_score).toBe(
			50
		)

		await submit(request, data, { moves: [spin], mystery_multiplier: null })
		const cleared = await heatRunScore(request, data)
		expect(cleared.run_scores[0].mean_run_score).toBe(25)
		expect(cleared.run_scores[0].judge_scores[0].mystery_multiplier).toBe(1)
	})

	test("a depth that is not a whole tenth from 1.0 to 2.0 is rejected", async ({
		request
	}) => {
		const data = await setupTestData(request, SQUIRT_SHEET)

		for (const bad of [0.9, 2.1, 1.55]) {
			const response = await submit(request, data, {
				moves: [],
				mystery_multiplier: bad
			})
			expect(response.status(), `depth ${bad}`).toBe(422)
		}
		const accepted = await submit(request, data, {
			moves: [],
			mystery_multiplier: 1.5
		})
		expect(accepted.status()).toBe(200)
	})

	test("a timed instance over 60 seconds is rejected and leaves the stored run unchanged", async ({
		request
	}) => {
		const data = await setupTestData(request, SQUIRT_SHEET)
		const mush = (await sheetMoves(request, data.scoresheetId))("Mystery/Mush")
		const timed = (seconds: number) => ({
			id: randomUUID(),
			move_id: mush,
			direction: "T",
			seconds
		})
		expect(
			(await submit(request, data, { moves: [timed(60)], mystery_multiplier: 1.2 }))
				.status()
		).toBe(200)

		const rejected = await submit(request, data, {
			moves: [timed(61)],
			mystery_multiplier: 2
		})

		expect(rejected.status()).toBe(422)
		const readBack = await request.get(
			`${BACKEND_URL}/getAthleteMovesAndBonuses/${data.heatId}/${data.athleteId}/${RUN_NUMBER}?judge_id=${JUDGE_ID}`
		)
		const stored = (await readBack.json()) as {
			moves: { seconds: number }[]
			mystery_multipliers: Record<string, number>
		}
		expect(stored.moves.map((m) => m.seconds)).toEqual([60])
		expect(stored.mystery_multipliers).toEqual({ [JUDGE_ID]: 1.2 })
	})

	test("a depth submitted with no moves is stored and changes no score", async ({
		request
	}) => {
		const data = await setupTestData(request, SQUIRT_SHEET)

		const response = await submit(request, data, {
			moves: [],
			mystery_multiplier: 1.4
		})

		expect(response.status()).toBe(200)
		const readBack = await request.get(
			`${BACKEND_URL}/getAthleteMovesAndBonuses/${data.heatId}/${data.athleteId}/${RUN_NUMBER}?judge_id=${JUDGE_ID}`
		)
		const stored = (await readBack.json()) as {
			moves: unknown[]
			mystery_multipliers: Record<string, number>
		}
		expect(stored.moves).toEqual([])
		expect(stored.mystery_multipliers).toEqual({ [JUDGE_ID]: 1.4 })
		const scores = await request.get(
			`${BACKEND_URL}/getHeatScores/${data.heatId}`
		)
		const [athleteScores] = (
			(await scores.json()) as {
				scores: { run_scores: unknown[]; highest_scoring_move: number }[]
			}
		).scores
		expect(athleteScores.run_scores).toEqual([])
		expect(athleteScores.highest_scoring_move).toBe(0)
	})

	test("two concurrent submissions for one judge's run end with the newer one, never a mix", async ({
		request
	}) => {
		const data = await setupTestData(request, SQUIRT_SHEET)
		const moveId = await sheetMoves(request, data.scoresheetId)
		const older = {
			id: randomUUID(),
			move_id: moveId("Cartwheel"),
			direction: "L"
		}
		const newer = {
			id: randomUUID(),
			move_id: moveId("Split Wheel"),
			direction: "L"
		}
		const olderRequestId = nextUuid7()
		const newerRequestId = nextUuid7()
		const post = (moves: object[], depth: number, requestId: string) =>
			request.post(
				`${BACKEND_URL}/addUpdateAthleteScore/${data.heatId}/${data.athleteId}/${RUN_NUMBER}/${JUDGE_ID}?phase_id=${data.phaseId}`,
				{
					data: {
						moves,
						bonuses: [],
						mystery_multiplier: depth,
						request_id: requestId
					}
				}
			)

		await Promise.all([
			post([older], 1.2, olderRequestId),
			post([newer], 1.8, newerRequestId)
		])

		const readBack = await request.get(
			`${BACKEND_URL}/getAthleteMovesAndBonuses/${data.heatId}/${data.athleteId}/${RUN_NUMBER}?judge_id=${JUDGE_ID}`
		)
		const stored = (await readBack.json()) as {
			moves: { id: string }[]
			mystery_multipliers: Record<string, number>
		}
		expect(stored.moves.map((m) => m.id)).toEqual([newer.id])
		expect(stored.mystery_multipliers).toEqual({ [JUDGE_ID]: 1.8 })
	})

	// One heat holds a seeded surface athlete and a seeded squirt athlete. Both
	// judges' depth of 1.6 multiplies only the squirt run.
	test("a mixed heat multiplies the squirt athlete and leaves the surface athlete alone", async ({
		request
	}) => {
		const squirt = await setupTestData(request, SQUIRT_SHEET)
		const surface = await setupTestData(request)
		const joined = await request.post(`${BACKEND_URL}/athleteheat/`, {
			data: [
				{
					id: randomUUID(),
					athlete_id: surface.athleteId,
					heat_id: squirt.heatId,
					phase_id: surface.phaseId
				}
			]
		})
		expect(joined.status()).toBe(201)
		const surfaceInSquirtHeat = { ...surface, heatId: squirt.heatId }
		const squirtMove = (await sheetMoves(request, squirt.scoresheetId))(
			"Split Wheel"
		)
		const movesResponse = await request.get(
			`${BACKEND_URL}/availablemoves/?sheet_id____list=${surface.scoresheetId}&limit=1`
		)
		const [surfaceMove] = (await movesResponse.json()) as {
			id: string
			direction: string
			fl_score: number
		}[]

		await submit(request, squirt, {
			moves: [{ id: randomUUID(), move_id: squirtMove, direction: "L" }],
			mystery_multiplier: 1.6
		})
		await submit(request, surfaceInSquirtHeat, {
			moves: [
				{
					id: randomUUID(),
					move_id: surfaceMove.id,
					direction: surfaceMove.direction === "FB" ? "F" : "L"
				}
			],
			mystery_multiplier: 1.6
		})

		const response = await request.get(
			`${BACKEND_URL}/getHeatScores/${squirt.heatId}`
		)
		const scores = ((await response.json()) as {
			scores: {
				athlete_id: string
				run_scores: {
					mean_run_score: number
					judge_scores: { mystery_multiplier: number }[]
				}[]
			}[]
		}).scores
		const runFor = (athleteId: string) =>
			scores.find((s) => s.athlete_id === athleteId)!.run_scores[0]
		expect(runFor(squirt.athleteId).mean_run_score).toBe(80)
		expect(runFor(squirt.athleteId).judge_scores[0].mystery_multiplier).toBe(
			1.6
		)
		expect(runFor(surface.athleteId).mean_run_score).toBe(
			surfaceMove.fl_score
		)
		expect(runFor(surface.athleteId).judge_scores[0].mystery_multiplier).toBe(
			1
		)
	})

	// 3 s of Mush at 20 per second is 60, and the judge's depth of 1.5 makes 90.
	test("a timed instance with a depth reads back as the multiplied mean and the judge's multiplier", async ({
		request
	}) => {
		const data = await setupTestData(request, SQUIRT_SHEET)
		const mush = (await sheetMoves(request, data.scoresheetId))("Mystery/Mush")

		const response = await submit(request, data, {
			moves: [
				{ id: randomUUID(), move_id: mush, direction: "T", seconds: 3 }
			],
			mystery_multiplier: 1.5
		})
		expect(response.status()).toBe(200)

		const heat = await heatRunScore(request, data)
		expect(heat.run_scores[0].mean_run_score).toBe(90)
		expect(heat.run_scores[0].judge_scores[0].mystery_multiplier).toBe(1.5)
		expect(heat.highest_scoring_move).toBe(60)
	})

	test("a locked run rejects a changed depth", async ({ request }) => {
		const data = await setupTestData(request, SQUIRT_SHEET)
		const moveId = await sheetMoves(request, data.scoresheetId)
		const move = { id: randomUUID(), move_id: moveId("Cartwheel"), direction: "L" }
		await submit(request, data, { moves: [move], mystery_multiplier: 1.2 })

		await setRunStatusOnce(
			BACKEND_URL,
			{
				heatId: data.heatId,
				phaseId: data.phaseId,
				athleteId: data.athleteId,
				runNumber: RUN_NUMBER
			},
			{ locked: true, did_not_start: false }
		)

		const changed = await submit(request, data, {
			moves: [move],
			mystery_multiplier: 2
		})
		expect(changed.status()).toBe(409)
		expect((await heatRunScore(request, data)).run_scores[0].mean_run_score).toBe(
			30
		)
	})

	// The scribe scores a Split Wheel with all three bonuses (200), holds the
	// Mush button for about 3 s and then about 2 s (60 + 40), and picks Chest
	// (1.6): (200 + 100) x 1.6 = 480, on screen and in the saved run.
	test("a scribe times two mushes, picks a depth, and the saved run is multiplied", async ({
		page,
		request
	}) => {
		const data = await setupTestData(request, SQUIRT_SHEET)
		const moveId = await sheetMoves(request, data.scoresheetId)
		const splitWheel = moveId("Split Wheel")
		const mush = moveId("Mystery/Mush")
		await proxyFrontendAPIToBackend(page)

		await page.goto("/scribe/1")
		await selectCompetitionAndHeat(page, data.competitionName, data.heatName)

		await page.getByTestId(`button-${splitWheel}-l`).click()
		const scored = page.getByTestId("scored-move-list")
		const splitWheelRow = scored
			.locator(".MuiPaper-root")
			.filter({ hasText: "Split Wheel" })
			.first()
		for (const chip of ["SC", "H"]) {
			await splitWheelRow.getByText(chip, { exact: true }).click()
		}

		const hold = page.getByTestId(`hold-${mush}`)
		for (const heldMs of [3300, 2300]) {
			await hold.hover()
			await page.mouse.down()
			await expect
				.poll(async () =>
					parseFloat(await page.getByTestId(`held-${mush}`).innerText())
				)
				.toBeGreaterThanOrEqual(heldMs / 1000)
			await page.mouse.up()
		}

		// A hold's seconds come from the wall clock, so a slow machine can add
		// one. The scribe corrects it with the stepper; do the same, newest first.
		const instances = scored.locator('[data-testid^="seconds-"]')
		await expect(instances).toHaveCount(2)
		for (const [index, target] of [2, 3].entries()) {
			const seconds = instances.nth(index)
			const stepper = seconds.locator("xpath=..")
			for (let attempt = 0; attempt < 4; attempt += 1) {
				const shown = parseInt((await seconds.innerText()).trim(), 10)
				if (shown === target) {
					break
				}
				await stepper
					.getByLabel(shown < target ? "one second more" : "one second less")
					.click()
			}
			await expect(seconds).toHaveText(`${target} s`)
		}

		await page.getByTestId("depth-1.6").click()

		await expect(page.getByText("400.00")).toBeVisible()
		await expect(page.getByText("250 × 1.6")).toBeVisible()
		await expect
			.poll(async () => (await heatRunScore(request, data)).run_scores[0]?.mean_run_score)
			.toBe(400)
	})
})

test.describe("the scoresheet's depth flag gates the multiplier", () => {
	const MOVE_VALUE = 50

	const createSheet = async (
		request: APIRequestContext,
		usesMysteryMultiplier: boolean
	): Promise<{ name: string; id: string; moveId: string }> => {
		const id = randomUUID()
		const name = `E2E Depth Gate ${Date.now()} ${id.slice(0, 8)}`
		const created = await request.post(`${BACKEND_URL}/scoresheet/`, {
			data: [{ id, name, uses_mystery_multiplier: usesMysteryMultiplier }]
		})
		expect(created.status()).toBe(201)
		const moveId = randomUUID()
		const saved = await request.post(
			`${BACKEND_URL}/addUpdateScoresheet/${id}`,
			{
				data: {
					moves: [
						{
							id: moveId,
							sheet_id: id,
							name: "Gate Move",
							fl_score: MOVE_VALUE,
							rb_score: 0,
							direction: "LR"
						}
					]
				}
			}
		)
		expect(saved.status()).toBe(200)

		return { name, id, moveId }
	}

	const setFlag = async (
		request: APIRequestContext,
		sheet: { id: string; moveId: string },
		flag: boolean
	) => {
		const response = await request.post(
			`${BACKEND_URL}/addUpdateScoresheet/${sheet.id}`,
			{
				data: {
					moves: [
						{
							id: sheet.moveId,
							sheet_id: sheet.id,
							name: "Gate Move",
							fl_score: MOVE_VALUE,
							rb_score: 0,
							direction: "LR"
						}
					],
					uses_mystery_multiplier: flag
				}
			}
		)
		expect(response.status()).toBe(200)
	}

	const scoreWithDepth = async (
		request: APIRequestContext,
		data: TestData,
		moveId: string,
		depth: number
	) => {
		const response = await submit(request, data, {
			moves: [{ id: randomUUID(), move_id: moveId, direction: "L" }],
			mystery_multiplier: depth
		})
		expect(response.status()).toBe(200)
	}

	const phaseTotal = async (request: APIRequestContext, data: TestData) => {
		const response = await request.get(
			`${BACKEND_URL}/getPhaseScores/${data.phaseId}`
		)
		expect(response.status()).toBe(200)

		return ((await response.json()) as { scores: { total_score: number }[] })
			.scores[0].total_score
	}

	const storedDepths = async (request: APIRequestContext, data: TestData) => {
		const response = await request.get(
			`${BACKEND_URL}/getAthleteMovesAndBonuses/${data.heatId}/${data.athleteId}/${RUN_NUMBER}?judge_id=${JUDGE_ID}`
		)

		return ((await response.json()) as {
			mystery_multipliers: Record<string, number>
		}).mystery_multipliers
	}

	test("turning the flag off stops a stored depth applying and turning it on restores it", async ({
		request
	}) => {
		const sheet = await createSheet(request, true)
		const data = await setupTestData(request, sheet.name)
		await scoreWithDepth(request, data, sheet.moveId, 1.4)
		expect((await heatRunScore(request, data)).run_scores[0].mean_run_score).toBe(
			70
		)
		expect(await phaseTotal(request, data)).toBe(70)

		await setFlag(request, sheet, false)

		const off = await heatRunScore(request, data)
		expect(off.run_scores[0].mean_run_score).toBe(50)
		expect(off.run_scores[0].judge_scores[0].mystery_multiplier).toBe(1)
		expect(await phaseTotal(request, data)).toBe(50)
		expect(await storedDepths(request, data)).toEqual({})

		await setFlag(request, sheet, true)

		expect((await heatRunScore(request, data)).run_scores[0].mean_run_score).toBe(
			70
		)
		expect(await storedDepths(request, data)).toEqual({ [JUDGE_ID]: 1.4 })
	})

	test("a depth submitted for an unflagged sheet is accepted but never applied", async ({
		request
	}) => {
		const sheet = await createSheet(request, false)
		const data = await setupTestData(request, sheet.name)

		await scoreWithDepth(request, data, sheet.moveId, 1.5)

		expect((await heatRunScore(request, data)).run_scores[0].mean_run_score).toBe(
			50
		)
		expect(await phaseTotal(request, data)).toBe(50)
	})

	test("one heat holding a flagged and an unflagged athlete multiplies only the flagged one", async ({
		request
	}) => {
		const flagged = await createSheet(request, true)
		const unflagged = await createSheet(request, false)
		const flaggedData = await setupTestData(request, flagged.name)
		const unflaggedData = await setupTestData(request, unflagged.name)
		// Bring the unflagged athlete into the flagged athlete's heat, on their own phase.
		const joined = await request.post(`${BACKEND_URL}/athleteheat/`, {
			data: [
				{
					id: randomUUID(),
					athlete_id: unflaggedData.athleteId,
					heat_id: flaggedData.heatId,
					phase_id: unflaggedData.phaseId
				}
			]
		})
		expect(joined.status()).toBe(201)
		const sharedHeat = { ...unflaggedData, heatId: flaggedData.heatId }

		await scoreWithDepth(request, flaggedData, flagged.moveId, 1.6)
		await scoreWithDepth(request, sharedHeat, unflagged.moveId, 1.6)

		const response = await request.get(
			`${BACKEND_URL}/getHeatScores/${flaggedData.heatId}`
		)
		const scores = ((await response.json()) as {
			scores: { athlete_id: string; run_scores: { mean_run_score: number }[] }[]
		}).scores
		const meanFor = (athleteId: string) =>
			scores.find((s) => s.athlete_id === athleteId)!.run_scores[0]
				.mean_run_score
		expect(meanFor(flaggedData.athleteId)).toBe(80)
		expect(meanFor(unflaggedData.athleteId)).toBe(50)
	})
})
