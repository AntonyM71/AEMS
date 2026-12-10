import { AvailableBonusType } from "../components/roles/scribe/InfoBar/ScoredMove"
import {
	directionType,
	movesType,
	scoredBonusType,
	scoredMovesType
} from "../components/roles/scribe/Interfaces"
import { groupBy, uniqBy } from "./collections"

const TIMED_INSTANCES_COUNTED = 2

const isTimedMove = (moveId: string, availableMoves: movesType[]): boolean =>
	availableMoves.find((m) => m.id === moveId)?.direction === "T"

/** Seconds times the move's points per second, plus the instance's distinct bonuses. */
export const timedInstancePoints = (
	instance: scoredMovesType,
	scoredBonuses: scoredBonusType[],
	moveData: movesType | undefined,
	availableBonuses: AvailableBonusType[]
): number =>
	(instance.seconds ?? 0) * (moveData?.fl_score ?? 0) +
	uniqBy(
		scoredBonuses.filter((b) => b.moveId === instance.id),
		"bonusId"
	).reduce((total, b) => total + getBonusScore(b, availableBonuses), 0)

interface TimedInstanceValue {
	id: string
	value: number
}

// One list per timed move, its instances worth most first, so the first
// TIMED_INSTANCES_COUNTED of each are the ones that count toward the run.
const rankTimedInstances = (
	scoredMoves: scoredMovesType[],
	scoredBonuses: scoredBonusType[],
	availableMoves: movesType[],
	availableBonuses: AvailableBonusType[]
): TimedInstanceValue[][] => {
	const timedByMove = groupBy(
		scoredMoves.filter((m) => isTimedMove(m.moveId, availableMoves)),
		(m) => m.moveId
	)

	return Object.entries(timedByMove).map(([moveId, instances]) => {
		const moveData = availableMoves.find((m) => m.id === moveId)

		return instances
			.map((instance) => ({
				id: instance.id,
				value: timedInstancePoints(
					instance,
					scoredBonuses,
					moveData,
					availableBonuses
				)
			}))
			.sort((a, b) => b.value - a.value)
	})
}

/** The scored timed-move instances that count toward the run's score. */
export const countedTimedMoveIds = (
	scoredMoves: scoredMovesType[],
	scoredBonuses: scoredBonusType[],
	availableMoves: movesType[],
	availableBonuses: AvailableBonusType[]
): Set<string> =>
	new Set(
		rankTimedInstances(
			scoredMoves,
			scoredBonuses,
			availableMoves,
			availableBonuses
		).flatMap((ranked) =>
			ranked.slice(0, TIMED_INSTANCES_COUNTED).map((i) => i.id)
		)
	)

const roundToHundredths = (value: number): number =>
	Math.round(value * 100) / 100

export function calculateSingleJudgeRunScore(
	scoredMoves: scoredMovesType[],
	scoredBonuses: scoredBonusType[],
	availableMoves: movesType[],
	availableBonuses: AvailableBonusType[],
	mysteryMultiplier = 1
): RunScoreInfo {
	const groupedMoves = groupBy(scoredMoves, (m) => m.moveId)
	const uniqueScoredMoves = Object.keys(groupedMoves).filter(
		(id) => !isTimedMove(id, availableMoves)
	)
	const countedTimedValues = rankTimedInstances(
		scoredMoves,
		scoredBonuses,
		availableMoves,
		availableBonuses
	).flatMap((ranked) =>
		ranked.slice(0, TIMED_INSTANCES_COUNTED).map((i) => i.value)
	)
	const scoredMoveScores = uniqueScoredMoves.map((id) => {
		const moveAvailableBonuses = availableBonuses.filter(
			(b) => b.move_id === id
		)
		const moveData = availableMoves.filter((m) => m.id === id)

		const scores: MoveScoreInfo[] = (
			moveData[0]?.direction.split("").map((d) => {
				if (!moveData) {
					return []
				}

				const same_move__and_direction = groupedMoves[id].filter(
					(gm) => gm.direction === d
				)
				if (same_move__and_direction.length === 0) {
					return []
				}
				const same_move_ids = same_move__and_direction.map(
					(gm) => gm.id
				)

				const same_move_and_direction_bonuses = scoredBonuses.filter(
					(b) => same_move_ids.includes(b.moveId)
				)

				return calculateMoveScore(
					same_move__and_direction[0],
					same_move_and_direction_bonuses,
					moveData,
					moveAvailableBonuses
				)
			}) || []
		).flat()

		return scores
	})

	const highestScoredMove = Math.max(
		0,
		...scoredMoveScores.flat().map((a) => a.value),
		...countedTimedValues
	)

	let runScore = countedTimedValues.reduce((total, v) => total + v, 0)
	scoredMoveScores.forEach((am) => {
		if (am && am.length === 1) {
			runScore = runScore + am[0].value
		} else if (am && am.length > 1) {
			const leftRightPartition = [
				am.filter((ami) =>
					frontLeftDirectionValues.includes(ami.direction)
				),
				am.filter(
					(ami) => !frontLeftDirectionValues.includes(ami.direction)
				)
			]

			leftRightPartition.forEach((directionalScoredMoves) => {
				if (directionalScoredMoves.length !== 0) {
					runScore =
						runScore +
						Math.max(
							0,
							...directionalScoredMoves.map((a) => a.value)
						)
				}
			})
		}
	})

	return {
		score: roundToHundredths(runScore * mysteryMultiplier),
		highestMove: highestScoredMove
	}
}

export const calculateMoveScore = (
	scoredMove: scoredMovesType,
	scoredBonuses: scoredBonusType[],
	availableMoves: movesType[],
	availableBonuses: AvailableBonusType[]
): MoveScoreInfo => {
	const baseMove = getScoredMoveValues(scoredMove, availableMoves)

	const moveBaseScore = getMoveBaseScore(scoredMove, availableMoves)
	const deduplicatedScoredBonuses = uniqBy(scoredBonuses, "bonusId")
	const scoredBonusValues = deduplicatedScoredBonuses.map((b) =>
		getBonusScore(b, availableBonuses)
	)

	return {
		baseMove: baseMove?.id ?? "",
		value: [moveBaseScore, ...scoredBonusValues].reduce(
			(runningTotal, score) => runningTotal + score,
			0
		),
		direction: scoredMove.direction,
		moveType: scoredMove.moveId
	}
}

export const getMoveBaseScore = (
	scoredMove: scoredMovesType,
	availableMoves: movesType[]
): number => {
	const scoredMoveValues = getScoredMoveValues(scoredMove, availableMoves)

	if (frontLeftDirectionValues.includes(scoredMove.direction)) {
		return scoredMoveValues?.fl_score ?? 0
	} else {
		return scoredMoveValues?.rb_score ?? 0
	}
}
export const getScoredMoveValues = (
	scoredMove: scoredMovesType,
	availableMoves: movesType[]
) => availableMoves.find((m) => m.id === scoredMove.moveId)

export const getBonusScore = (
	scoredBonus: scoredBonusType,
	availableBonuses: AvailableBonusType[]
): number => {
	const scoredBonusValues = availableBonuses.find(
		(b) => b.id === scoredBonus.bonusId
	)

	return scoredBonusValues?.score ?? 0
}

export interface MoveScoreInfo {
	baseMove: string
	value: number
	direction: directionType
	moveType: string
}

export interface RunScoreInfo {
	score: number
	highestMove: number
}

const frontLeftDirectionValues = ["LF", "L", "F", "S"]
