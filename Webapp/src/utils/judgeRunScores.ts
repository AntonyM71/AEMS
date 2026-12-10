import { ScoredMovesAndBonusesResponse } from "../redux/services/aemsApi"
import { AvailableBonusType } from "../components/roles/scribe/InfoBar/ScoredMove"
import {
	convertListToScoredBonusType,
	convertListToScoredMovesType,
	movesType,
	scoredMovesType
} from "../components/roles/scribe/Interfaces"
import { calculateSingleJudgeRunScore } from "./scoringUtils"

export const judgeIdsFor = (maxJudges: number): string[] =>
	Array.from({ length: maxJudges }, (_, i) => String(i + 1))

export const calculateMoveAndBonusScore = (
	data: ScoredMovesAndBonusesResponse,
	availableMoves: movesType[],
	availableBonuses: AvailableBonusType[],
	judgeId?: string
): number =>
	calculateSingleJudgeRunScore(
		convertListToScoredMovesType(data.moves),
		convertListToScoredBonusType(data.bonuses),
		availableMoves,
		availableBonuses,
		(judgeId && data.mystery_multipliers?.[judgeId]) || 1
	).score

/** Splits a run's streamed moves by judge and scores each judge's share. */
export const judgeRunScores = (
	maxJudges: number,
	streamMoveData: ScoredMovesAndBonusesResponse | undefined,
	availableMoves: movesType[],
	availableBonuses: AvailableBonusType[]
) => {
	const allJudgeScores: Record<string, number> = {}
	const allJudgeMoveAndBonusData: Record<
		string,
		ScoredMovesAndBonusesResponse
	> = {}
	judgeIdsFor(maxJudges).forEach((jid) => {
		const judgeData: ScoredMovesAndBonusesResponse = {
			moves:
				streamMoveData?.moves?.filter((m) => m.judge_id === jid) ?? [],
			bonuses:
				streamMoveData?.bonuses?.filter((b) => b.judge_id === jid) ??
				[],
			mystery_multipliers: streamMoveData?.mystery_multipliers
		}
		allJudgeScores[jid] = calculateMoveAndBonusScore(
			judgeData,
			availableMoves,
			availableBonuses,
			jid
		)
		allJudgeMoveAndBonusData[jid] = judgeData
	})

	return { allJudgeScores, allJudgeMoveAndBonusData }
}

// The sum before the judge's depth is applied, shown beside the multiplied total.
export const depthBreakdown = (
	usesMysteryMultiplier: boolean,
	judge: number,
	scoredMoves: scoredMovesType[],
	moveAndBonusData: ScoredMovesAndBonusesResponse | undefined,
	availableMoves: movesType[],
	availableBonuses: AvailableBonusType[]
) =>
	usesMysteryMultiplier
		? {
				multiplier: moveAndBonusData?.mystery_multipliers?.[judge] ?? 1,
				sum: calculateSingleJudgeRunScore(
					scoredMoves,
					convertListToScoredBonusType(
						moveAndBonusData?.bonuses ?? []
					),
					availableMoves,
					availableBonuses,
					1
				).score
		  }
		: undefined
