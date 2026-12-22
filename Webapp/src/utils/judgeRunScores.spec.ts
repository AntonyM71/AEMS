import { ScoredMovesAndBonusesResponse } from "../redux/services/aemsApi"
import { convertListToScoredMovesType } from "../components/roles/scribe/Interfaces"
import { depthBreakdown, judgeRunScores } from "./judgeRunScores"

const cartwheel = {
	id: "cart",
	name: "Cartwheel",
	fl_score: 10,
	rb_score: 20,
	direction: "LR" as const
}

const moveFor = (judge: string, direction: string) => ({
	id: `m-${judge}`,
	move_id: "cart",
	heat_id: "heat-1",
	run_number: 0,
	phase_id: "phase-1",
	judge_id: judge,
	athlete_id: "athlete-1",
	direction
})

const stream: ScoredMovesAndBonusesResponse = {
	moves: [moveFor("1", "L"), moveFor("2", "R")],
	bonuses: [],
	mystery_multipliers: { 1: 1.4, 2: 1.8 }
}

describe("judgeRunScores", () => {
	it("scores each judge's own moves at that judge's depth", () => {
		const { allJudgeScores } = judgeRunScores(2, stream, [cartwheel], [])

		expect(allJudgeScores).toEqual({ 1: 14, 2: 36 })
	})

	it("scores a judge with no moves as zero and keeps their empty data", () => {
		const { allJudgeScores, allJudgeMoveAndBonusData } = judgeRunScores(
			3,
			stream,
			[cartwheel],
			[]
		)

		expect(allJudgeScores["3"]).toBe(0)
		expect(allJudgeMoveAndBonusData["3"].moves).toEqual([])
	})
})

describe("depthBreakdown", () => {
	it("returns the unmultiplied sum and the judge's depth on a flagged sheet", () => {
		const judgeTwo = convertListToScoredMovesType([moveFor("2", "R")])

		expect(
			depthBreakdown(true, 2, judgeTwo, stream, [cartwheel], [])
		).toEqual({ multiplier: 1.8, sum: 20 })
	})

	it("returns nothing on a sheet without the multiplier", () => {
		expect(
			depthBreakdown(false, 1, [], stream, [cartwheel], [])
		).toBeUndefined()
	})
})
