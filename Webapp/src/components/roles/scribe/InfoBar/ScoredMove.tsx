import Grid from "@mui/material/Grid2"
import IconButton from "@mui/material/IconButton"
import Paper from "@mui/material/Paper"
import Typography from "@mui/material/Typography"
import React from "react"
import { useDispatch } from "react-redux"
import { v4 as uuidv4 } from "uuid"
import { DoubleClickDeleteButton } from "../../../DoubleClickDeleteButton"
import {
	updateScoredBonuses,
	updateScoredMoves
} from "../../../../redux/atoms/scoring"
import { AvailableBonusesResponse } from "../../../../redux/services/aemsApi"
import { sortBonuses } from "../../../ScoresheetBuilder/ScoresheetBuilder"
import { BonusChip } from "../BonusChip"
import { MAX_TIMED_SECONDS } from "../MoveCard"
import {
	movesType,
	removeScoredMoveType,
	scoredBonusType,
	scoredMovesType
} from "../Interfaces"

interface ScoredMovePropsType {
	scoredMove: scoredMovesType
	scoredMovesList: scoredMovesType[]
	scoredBonuses: scoredBonusType[]
	availableMoves: movesType[]
	availableBonuses: AvailableBonusType[]
	chipActionsDisabled?: boolean
	isTimedInstanceCounted?: boolean
}

interface TimedScoredMoveProps {
	scoredMove: scoredMovesType
	scoredMovesList: scoredMovesType[]
	moveData: movesType
	chipActionsDisabled: boolean
	isCounted: boolean
	onRemove: () => void
	children?: React.ReactNode
}

// A timed instance shows its seconds with steppers instead of a direction, and
// is dimmed when it is not one of the best instances counting toward the run.
const TimedScoredMove = ({
	scoredMove,
	scoredMovesList,
	moveData,
	chipActionsDisabled,
	isCounted,
	onRemove,
	children
}: TimedScoredMoveProps) => {
	const dispatch = useDispatch()
	const seconds = scoredMove.seconds ?? 0
	const setSeconds = (newSeconds: number) =>
		dispatch(
			updateScoredMoves(
				scoredMovesList.map((sm) =>
					sm.id === scoredMove.id
						? {
								...sm,
								seconds: Math.min(
									MAX_TIMED_SECONDS,
									Math.max(0, newSeconds)
								)
						  }
						: sm
				)
			)
		)

	return (
		<Paper
			sx={{
				padding: "0.5em",
				height: "max-content",
				width: "100%",
				opacity: isCounted ? 1 : 0.6
			}}
		>
			<Grid
				container
				spacing={1}
				justifyContent="space-between"
				alignItems="center"
			>
				{!chipActionsDisabled && (
					<Grid>
						<DoubleClickDeleteButton
							onDelete={onRemove}
							testId={"scored-remove-" + scoredMove.id}
							iconFontSize="small"
						/>
					</Grid>
				)}
				<Grid size="auto">
					<Typography>{moveData.name}</Typography>
					{!isCounted && (
						<Typography variant="caption" color="text.secondary">
							Not counted
						</Typography>
					)}
				</Grid>
				<Grid>
					<IconButton
						size="small"
						aria-label="one second less"
						disabled={chipActionsDisabled || seconds <= 0}
						onClick={() => setSeconds(seconds - 1)}
					>
						−
					</IconButton>
					<Typography
						display="inline"
						data-testid={`seconds-${scoredMove.id}`}
					>
						{seconds} s
					</Typography>
					<IconButton
						size="small"
						aria-label="one second more"
						disabled={
							chipActionsDisabled || seconds >= MAX_TIMED_SECONDS
						}
						onClick={() => setSeconds(seconds + 1)}
					>
						+
					</IconButton>
				</Grid>
				{children}
			</Grid>
		</Paper>
	)
}

const ScoredMove = React.memo(
	({
		scoredMove,
		scoredMovesList,
		scoredBonuses,
		availableMoves,
		availableBonuses,
		chipActionsDisabled = false,
		isTimedInstanceCounted = true
	}: ScoredMovePropsType) => {
		const dispatch = useDispatch()
		const scoredMoveBonuses = scoredBonuses.filter(
			(b) => b.moveId === scoredMove.id
		)

		const bonusNamed = (name: string) =>
			availableBonuses.find(
				(b) =>
					b.move_id === scoredMove.moveId &&
					b.name.toLowerCase() === name
			)
		// A huge move is an air move, except where the scoresheet gives Air no points (Space Godzilla).
		const withAirForNewHuge = (
			newMoveBonuses: scoredBonusType[]
		): scoredBonusType[] => {
			const huge = bonusNamed("huge")
			const air = bonusNamed("air")
			const hugeAdded =
				huge &&
				newMoveBonuses.some((b) => b.bonusId === huge.id) &&
				!scoredMoveBonuses.some((b) => b.bonusId === huge.id)
			const airMissing =
				air &&
				air.score > 0 &&
				!newMoveBonuses.some((b) => b.bonusId === air.id)

			return hugeAdded && airMissing
				? [
						...newMoveBonuses,
						{ id: uuidv4(), moveId: scoredMove.id, bonusId: air.id }
				  ]
				: newMoveBonuses
		}

		const updateScoredMoveBonuses = (newMoveBonuses: scoredBonusType[]) => {
			newMoveBonuses = withAirForNewHuge(newMoveBonuses)
			const otherMoveBonuses = scoredBonuses.filter(
				(b) => b.moveId !== scoredMove.id
			)

			const newBonusList = [...otherMoveBonuses, ...newMoveBonuses]
			dispatch(updateScoredBonuses(newBonusList))
		}
		const removeScoredMove: removeScoredMoveType = (id: string) => {
			if (!chipActionsDisabled) {
				const newScoredMoves: scoredMovesType[] =
					scoredMovesList.filter(
						(sm: scoredMovesType) => sm.id !== id
					)
				updateScoredMoveBonuses([])
				dispatch(updateScoredMoves(newScoredMoves))
			}
		}

		const moveData = availableMoves.find(
			(move) => move.id === scoredMove.moveId
		)
		const scoredMoveAvailableBonuses = availableBonuses
			.filter((bonus) => bonus.move_id === scoredMove.moveId)
			.sort(sortBonuses)
		if (moveData?.direction === "T") {
			return (
				<TimedScoredMove
					scoredMove={scoredMove}
					scoredMovesList={scoredMovesList}
					moveData={moveData}
					chipActionsDisabled={chipActionsDisabled}
					isCounted={isTimedInstanceCounted}
					onRemove={() => removeScoredMove(scoredMove.id)}
				>
					{scoredMoveAvailableBonuses
						.filter((availableBonus) => availableBonus.score > 0)
						.map((availableBonus) => (
							<BonusChip
								key={`${scoredMove.id}-${availableBonus.id}`}
								availableBonus={availableBonus}
								scoredMove={scoredMove}
								scoredMoveBonuses={scoredMoveBonuses}
								chipActionsDisabled={chipActionsDisabled}
								updateScoredMoveBonuses={
									updateScoredMoveBonuses
								}
							/>
						))}
				</TimedScoredMove>
			)
		}
		if (moveData) {
			return (
				<Paper
					sx={{
						padding: "0.5em",
						height: "max-content",
						width: "100%"
					}}
				>
					<Grid
						container
						spacing={0}
						justifyContent="space-between"
						alignItems="center"
					>
						{!chipActionsDisabled ? (
							<Grid>
								<DoubleClickDeleteButton
									onDelete={() =>
										removeScoredMove(scoredMove.id)
									}
									testId={"scored-remove-" + scoredMove.id}
									iconFontSize="small"
								/>
							</Grid>
						) : (
							<></>
						)}
						<Grid>
							<Typography
								fontWeight={"fontWeightBold"}
								align="center"
							>
								{scoredMove.direction}
							</Typography>
						</Grid>
						<Grid size={4}>
							<Typography align="center" display="inline">
								{moveData.name}
							</Typography>
						</Grid>

						{scoredMoveAvailableBonuses.map((availableBonus) => (
							<BonusChip
								key={`${scoredMove.id}-${availableBonus.id}`}
								availableBonus={availableBonus}
								scoredMove={scoredMove}
								scoredMoveBonuses={scoredMoveBonuses}
								chipActionsDisabled={chipActionsDisabled}
								updateScoredMoveBonuses={
									updateScoredMoveBonuses
								}
							/>
						))}
					</Grid>
				</Paper>
			)
		} else {
			return <div>Unknown</div>
		}
	}
)

export type AvailableBonusType = AvailableBonusesResponse

export default ScoredMove
