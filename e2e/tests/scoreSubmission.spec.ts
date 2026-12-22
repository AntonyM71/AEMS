import { expect, test, type APIRequestContext } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { fetchMoveWithBonus, fetchTwoMoves } from "./helpers/moves"
import { setRunStatusOnce, type RunStatusFields } from "./helpers/runStatus"
import { setupTestData, type TestData } from "./helpers/testData"
import { nextUuid7 } from "./helpers/uuid7"

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8000"

const JUDGE_ID = "1"
const RUN_NUMBER = 0

interface ScoredMove {
	id: string
	move_id: string
	direction: string
}

interface ScoreOptions {
	bonuses?: { id: string; bonus_id: string; move_id: string }[]
	requestId?: string
	judgeId?: string
	runNumber?: number
}

const postScore = (
	request: APIRequestContext,
	data: TestData,
	moves: { id: string; move_id: string; direction: string }[],
	{
		bonuses = [],
		requestId = nextUuid7(),
		judgeId = JUDGE_ID,
		runNumber = RUN_NUMBER
	}: ScoreOptions = {}
) =>
	request.post(
		`${BACKEND_URL}/addUpdateAthleteScore/${data.heatId}/${data.athleteId}/${runNumber}/${judgeId}?phase_id=${data.phaseId}`,
		{ data: { moves, bonuses, request_id: requestId } }
	)

const submitScore = async (
	request: APIRequestContext,
	data: TestData,
	moves: { id: string; move_id: string; direction: string }[],
	options: ScoreOptions = {}
): Promise<void> => {
	const response = await postScore(request, data, moves, options)
	expect(response.status()).toBe(200)
}

const readBack = async (
	request: APIRequestContext,
	data: TestData,
	judgeId = JUDGE_ID
): Promise<{ moves: ScoredMove[]; bonuses: { bonus_id: string }[] }> => {
	const response = await request.get(
		`${BACKEND_URL}/getAthleteMovesAndBonuses/${data.heatId}/${data.athleteId}/${RUN_NUMBER}?judge_id=${judgeId}`
	)
	expect(response.status()).toBe(200)

	return response.json()
}

const readBackMoves = async (
	request: APIRequestContext,
	data: TestData,
	judgeId = JUDGE_ID
): Promise<ScoredMove[]> => (await readBack(request, data, judgeId)).moves

const readRunStatuses = async (
	request: APIRequestContext,
	data: TestData,
	runNumber: number
): Promise<RunStatusFields[]> => {
	const response = await request.get(
		`${BACKEND_URL}/run_status/?heat_id____list=${data.heatId}` +
			`&phase_id____list=${data.phaseId}&athlete_id____list=${data.athleteId}` +
			`&run_number____list=${runNumber}`
	)
	expect(response.status()).toBe(200)

	return response.json()
}

const setStatus = (data: TestData, runNumber: number, fields: RunStatusFields) =>
	setRunStatusOnce(
		BACKEND_URL,
		{
			heatId: data.heatId,
			phaseId: data.phaseId,
			athleteId: data.athleteId,
			runNumber
		},
		fields
	)

const identify = (moves: ScoredMove[]) =>
	moves
		.map((m) => `${m.move_id}:${m.direction}`)
		.sort()

test.describe("score submission", { tag: "@api" }, () => {
	// The scribe posts its whole move list on every edit, and the server
	// replaces what it holds with that list. A second submission must therefore
	// end up with exactly its own moves — appending would double-count the
	// first, and dropping them would erase the judge's earlier work.
	test("a later submission replaces the judge's earlier one", async ({
		request
	}) => {
		const data = await setupTestData(request)
		const [first, second] = await fetchTwoMoves(request, BACKEND_URL, data.scoresheetId)

		const firstMove = {
			id: randomUUID(),
			move_id: first.moveId,
			direction: first.direction
		}
		await submitScore(request, data, [firstMove])

		expect(identify(await readBackMoves(request, data))).toEqual(
			identify([firstMove as ScoredMove])
		)

		const secondMove = {
			id: randomUUID(),
			move_id: second.moveId,
			direction: second.direction
		}
		await submitScore(request, data, [firstMove, secondMove])

		const afterSecond = await readBackMoves(request, data)
		expect(afterSecond).toHaveLength(2)
		expect(identify(afterSecond)).toEqual(
			identify([firstMove, secondMove] as ScoredMove[])
		)
	})

	// Scribe screens retry and reconnect, so an older request can reach the
	// server after a newer one has already applied. It must not overwrite it.
	test("an older submission arriving after a newer one is rejected and the newer one stays", async ({
		request
	}) => {
		const data = await setupTestData(request)
		const [first, second] = await fetchTwoMoves(request, BACKEND_URL, data.scoresheetId)
		const olderId = nextUuid7()
		const newerId = nextUuid7()
		const olderMove = { id: randomUUID(), move_id: first.moveId, direction: first.direction }
		const newerMove = { id: randomUUID(), move_id: second.moveId, direction: second.direction }

		const newer = await postScore(request, data, [newerMove], { requestId: newerId })
		expect(newer.status()).toBe(200)
		const older = await postScore(request, data, [olderMove], { requestId: olderId })

		expect(older.status()).toBe(409)
		expect(identify(await readBackMoves(request, data))).toEqual(
			identify([newerMove] as ScoredMove[])
		)
	})

	test("resubmitting the same request id is accepted and replaces the moves", async ({
		request
	}) => {
		const data = await setupTestData(request)
		const [first, second] = await fetchTwoMoves(request, BACKEND_URL, data.scoresheetId)
		const requestId = nextUuid7()
		const firstMove = { id: randomUUID(), move_id: first.moveId, direction: first.direction }
		const secondMove = { id: randomUUID(), move_id: second.moveId, direction: second.direction }

		expect((await postScore(request, data, [firstMove], { requestId })).status()).toBe(200)
		expect((await postScore(request, data, [secondMove], { requestId })).status()).toBe(200)

		expect(identify(await readBackMoves(request, data))).toEqual(
			identify([secondMove] as ScoredMove[])
		)
	})

	test("a submission leaves another judge's moves untouched", async ({ request }) => {
		const data = await setupTestData(request)
		const [first, second] = await fetchTwoMoves(request, BACKEND_URL, data.scoresheetId)
		const otherJudgesMove = { id: randomUUID(), move_id: second.moveId, direction: second.direction }
		const thisJudgesMove = { id: randomUUID(), move_id: first.moveId, direction: first.direction }
		await submitScore(request, data, [otherJudgesMove], { judgeId: "2" })

		await submitScore(request, data, [thisJudgesMove])

		expect(identify(await readBackMoves(request, data, "2"))).toEqual(
			identify([otherJudgesMove] as ScoredMove[])
		)
		expect(identify(await readBackMoves(request, data))).toEqual(
			identify([thisJudgesMove] as ScoredMove[])
		)
	})

	test("replacing the moves also replaces the bonuses scored on them", async ({ request }) => {
		const data = await setupTestData(request)
		const withBonus = await fetchMoveWithBonus(request, BACKEND_URL, data.scoresheetId)
		const scoredMove = { id: randomUUID(), move_id: withBonus.moveId, direction: withBonus.direction }
		const scoredBonus = { id: randomUUID(), bonus_id: withBonus.bonusId, move_id: scoredMove.id }
		await submitScore(request, data, [scoredMove], { bonuses: [scoredBonus] })
		expect((await readBack(request, data)).bonuses).toHaveLength(1)

		await submitScore(request, data, [scoredMove])

		expect((await readBack(request, data)).bonuses).toHaveLength(0)
	})

	// Judges score bonuses only on their own submitted moves. A bonus pointing at
	// another judge's move or at nothing must be refused, saving none of it.
	test("a bonus on a move outside the submission is rejected", async ({ request }) => {
		const data = await setupTestData(request)
		const withBonus = await fetchMoveWithBonus(request, BACKEND_URL, data.scoresheetId)
		const move = { id: randomUUID(), move_id: withBonus.moveId, direction: withBonus.direction }
		const bonusOn = (moveId: string) => ({ id: randomUUID(), bonus_id: withBonus.bonusId, move_id: moveId })

		const otherJudgesMove = { ...move, id: randomUUID() }
		await submitScore(request, data, [otherJudgesMove], { judgeId: "2" })

		for (const foreignMoveId of [otherJudgesMove.id, randomUUID()]) {
			const response = await postScore(request, data, [move], { bonuses: [bonusOn(foreignMoveId)] })
			expect(response.status()).toBe(422)
		}

		const stored = await readBack(request, data)
		expect(stored.moves).toHaveLength(0)
		expect(stored.bonuses).toHaveLength(0)
	})

	// Clearing every move is an ordinary submission carrying an empty list.
	test("submitting an empty list clears the judge's moves", async ({
		request
	}) => {
		const data = await setupTestData(request)
		const [first] = await fetchTwoMoves(request, BACKEND_URL, data.scoresheetId)

		await submitScore(request, data, [
			{
				id: randomUUID(),
				move_id: first.moveId,
				direction: first.direction
			}
		])
		expect(await readBackMoves(request, data)).toHaveLength(1)

		await submitScore(request, data, [])
		expect(await readBackMoves(request, data)).toHaveLength(0)
	})
})

test.describe("run status", { tag: "@api" }, () => {
	test("locking one run leaves the athlete's other runs open", async ({ request }) => {
		const data = await setupTestData(request)
		const [move] = await fetchTwoMoves(request, BACKEND_URL, data.scoresheetId)
		const scored = [{ id: randomUUID(), move_id: move.moveId, direction: move.direction }]
		await setStatus(data, 0, { locked: true, did_not_start: false })

		expect((await postScore(request, data, scored, { runNumber: 0 })).status()).toBe(409)
		expect((await postScore(request, data, scored, { runNumber: 1 })).status()).toBe(200)
	})

	test("locking then unlocking a run updates its one status and reopens the run", async ({
		request
	}) => {
		const data = await setupTestData(request)
		const [move] = await fetchTwoMoves(request, BACKEND_URL, data.scoresheetId)
		const scored = [{ id: randomUUID(), move_id: move.moveId, direction: move.direction }]

		await setStatus(data, 0, { locked: true, did_not_start: false })
		await setStatus(data, 0, { locked: false, did_not_start: true })

		expect(await readRunStatuses(request, data, 0)).toEqual([
			expect.objectContaining({ locked: false, did_not_start: true })
		])
		expect((await postScore(request, data, scored)).status()).toBe(200)
	})
})
