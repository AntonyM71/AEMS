import { expect, test, type APIRequestContext } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { fetchTwoMoves } from "./helpers/moves"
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

const postScore = (
	request: APIRequestContext,
	data: TestData,
	moves: { id: string; move_id: string; direction: string }[],
	requestId: string = nextUuid7()
) =>
	request.post(
		`${BACKEND_URL}/addUpdateAthleteScore/${data.heatId}/${data.athleteId}/${RUN_NUMBER}/${JUDGE_ID}?phase_id=${data.phaseId}`,
		{ data: { moves, bonuses: [], request_id: requestId } }
	)

const submitScore = async (
	request: APIRequestContext,
	data: TestData,
	moves: { id: string; move_id: string; direction: string }[]
): Promise<void> => {
	const response = await postScore(request, data, moves)
	expect(response.status()).toBe(200)
}

const readBackMoves = async (
	request: APIRequestContext,
	data: TestData
): Promise<ScoredMove[]> => {
	const response = await request.get(
		`${BACKEND_URL}/getAthleteMovesAndBonuses/${data.heatId}/${data.athleteId}/${RUN_NUMBER}?judge_id=${JUDGE_ID}`
	)
	expect(response.status()).toBe(200)
	const body = (await response.json()) as { moves: ScoredMove[] }

	return body.moves
}

const identify = (moves: ScoredMove[]) =>
	moves
		.map((m) => `${m.move_id}:${m.direction}`)
		.sort()

test.describe("score submission", () => {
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

		const newer = await postScore(request, data, [newerMove], newerId)
		expect(newer.status()).toBe(200)
		const older = await postScore(request, data, [olderMove], olderId)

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

		expect((await postScore(request, data, [firstMove], requestId)).status()).toBe(200)
		expect((await postScore(request, data, [secondMove], requestId)).status()).toBe(200)

		expect(identify(await readBackMoves(request, data))).toEqual(
			identify([secondMove] as ScoredMove[])
		)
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
