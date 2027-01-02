import Button from "@mui/material/Button"
import Divider from "@mui/material/Divider"
import Grid from "@mui/material/Grid2"
import Modal from "@mui/material/Modal"
import Paper from "@mui/material/Paper"
import Skeleton from "@mui/material/Skeleton"
import Typography from "@mui/material/Typography"
import React from "react"
import { useSelector } from "react-redux"
import {
	getMysteryMultiplier,
	getScoredBonuses,
	getScoredMoves
} from "../../../redux/atoms/scoring"

import {
	PydanticBonusRelationship,
	useGetBonusRelationshipsScoresheetScoresheetIdBonusRelationshipsGetQuery,
	useGetManyAvailablebonusesGetQuery
} from "../../../redux/services/aemsApi"
import {
	calculateSingleJudgeRunScore,
	countedTimedMoveIds
} from "../../../utils/scoringUtils"
import { HeatScoreTable } from "../../competition/HeatScoreTable"
import { SelectorDisplay } from "../../competition/MainSelector"
import { DepthSelector } from "./InfoBar/DepthSelector"
import { useUsesMysteryMultiplier } from "./useUsesMysteryMultiplier"
import { PaddlerSelector } from "./InfoBar/PaddlerSelector"
import { RunSelector } from "./InfoBar/Runselector"
import ScoredMove, { AvailableBonusType } from "./InfoBar/ScoredMove"
import { movesType, scoredMovesType } from "./Interfaces"
export interface AthleteInfo {
	id: string
	first_name: string
	last_name: string
	bib: string
	scoresheet: string
	affiliation?: string | null
}
interface PropsType {
	paddlerInfo: AthleteInfo
	availableMoves: movesType[] | undefined
	isFetchingScoredMoves: boolean
	isRunLocked?: boolean
}

export const InfoBar = ({
	paddlerInfo,
	availableMoves,
	isFetchingScoredMoves,
	isRunLocked
}: PropsType) => {
	const [open, setOpen] = React.useState(false)

	const scoredMoves = useSelector(getScoredMoves)
	const { currentData: availableBonuses } =
		useGetManyAvailablebonusesGetQuery(
			{
				sheetIdList: [paddlerInfo.scoresheet]
			},
			{ refetchOnReconnect: true }
		)
	const bonusRelationships =
		useGetBonusRelationshipsScoresheetScoresheetIdBonusRelationshipsGetQuery(
			{ scoresheetId: paddlerInfo.scoresheet },
			{ skip: !paddlerInfo.scoresheet, refetchOnReconnect: true }
		)

	const usesMysteryMultiplier = useUsesMysteryMultiplier(
		paddlerInfo.scoresheet
	)

	const handleOpen = () => setOpen(true)
	const handleClose = () => setOpen(false)

	return (
		<div style={{ height: "100%" }}>
			<Modal
				open={open}
				onClose={handleClose}
				aria-labelledby="modal-modal-title"
				aria-describedby="modal-modal-description"
			>
				<Paper sx={style}>
					<HeatScoreTable />
				</Paper>
			</Modal>
			<Grid container spacing={1}>
				<Grid size={10}>
					<SelectorDisplay
						showDetailed={false}
						showEvent={false}
						showPhase={false}
					/>
				</Grid>
				<Grid size={2}>
					<Button
						onClick={handleOpen}
						variant="contained"
						fullWidth
						sx={{ height: "100%" }}
					>
						Heat Scores
					</Button>
				</Grid>
				<Grid size={3}>
					<CurrentScoreCalculation
						availableMoves={availableMoves}
						availableBonuses={availableBonuses}
						usesMysteryMultiplier={usesMysteryMultiplier}
					/>
				</Grid>
				<Grid size={6}>
					<PaddlerSelector paddlerInfo={paddlerInfo} />
				</Grid>
				<Grid size={3}>
					<RunSelector />
				</Grid>
				{usesMysteryMultiplier && (
					<Grid size={12}>
						<DepthSelector
							disabled={isRunLocked || isFetchingScoredMoves}
						/>
					</Grid>
				)}
				<Grid size={12}>
					<Divider />
				</Grid>

				{isFetchingScoredMoves ? (
					<Skeleton sx={{ width: "100%", height: "100%" }} />
				) : (
					<Grid size={12}>
						{bonusRelationships.isError &&
							!bonusRelationships.currentData && (
								<Button
									onClick={() =>
										void bonusRelationships.refetch()
									}
								>
									Retry loading bonus relationships
								</Button>
							)}
						<ScoredMoveList
							scoredMoves={scoredMoves}
							availableMoves={availableMoves}
							availableBonuses={
								!bonusRelationships.currentData
									? undefined
									: availableBonuses
							}
							bonusRelationships={bonusRelationships.currentData}
							isRunLocked={isRunLocked}
						/>
					</Grid>
				)}
			</Grid>
		</div>
	)
}

export const CurrentScoreCalculation = ({
	availableMoves,
	availableBonuses,
	usesMysteryMultiplier = false
}: {
	availableMoves: movesType[] | undefined
	availableBonuses: AvailableBonusType[] | undefined
	usesMysteryMultiplier?: boolean
}) => {
	const scoredMoves = useSelector(getScoredMoves)
	const scoredBonuses = useSelector(getScoredBonuses)
	const multiplier = useSelector(getMysteryMultiplier)
	const run = (mysteryMultiplier: number) =>
		calculateSingleJudgeRunScore(
			scoredMoves,
			scoredBonuses,
			availableMoves || [],
			availableBonuses || [],
			mysteryMultiplier
		).score

	return (
		<CurrentScore
			currentScore={run(multiplier)}
			multiplication={
				usesMysteryMultiplier ? { sum: run(1), multiplier } : undefined
			}
		/>
	)
}

export const CurrentScore = ({
	currentScore,
	multiplication
}: {
	currentScore: number
	multiplication?: { sum: number; multiplier: number }
}) => (
	<Paper
		sx={{
			padding: "0.5em",
			height: "100%"
		}}
	>
		<Typography>Score:</Typography>
		<div style={{ textAlign: "center" }}>
			<Typography>
				{multiplication ? currentScore.toFixed(2) : currentScore}
			</Typography>
			{multiplication && (
				<Typography variant="caption" color="text.secondary">
					{`${
						multiplication.sum
					} × ${multiplication.multiplier.toFixed(1)}`}
				</Typography>
			)}
		</div>
	</Paper>
)

export const ScoredMoveList = ({
	scoredMoves,
	availableMoves,
	availableBonuses,
	bonusRelationships,
	isRunLocked
}: {
	scoredMoves: scoredMovesType[]
	availableMoves: movesType[] | undefined
	availableBonuses: AvailableBonusType[] | undefined
	bonusRelationships?: PydanticBonusRelationship[]
	isRunLocked?: boolean
}) => {
	const scoredBonuses = useSelector(getScoredBonuses)

	if (!availableMoves || !availableBonuses) {
		return <Skeleton sx={{ width: "100%", height: "100%" }} />
	}
	const countedTimedIds = countedTimedMoveIds(
		scoredMoves,
		scoredBonuses,
		availableMoves,
		availableBonuses
	)

	return (
		<Grid
			container
			spacing={1}
			direction="row"
			data-testid="scored-move-list"
			style={{
				maxHeight: "calc(100vh - 310px)", // this is a bit fragile,
				overflowY: "scroll"
			}}
		>
			<Grid size={4}>
				<Typography>Move Listing</Typography>
			</Grid>
			{[...scoredMoves] // put these into a new array so that reverse works
				.reverse()
				.map((scoredMove: scoredMovesType) => (
					<Grid key={scoredMove.id} size={12}>
						<ScoredMove
							key={scoredMove.id}
							scoredMove={scoredMove}
							scoredMovesList={scoredMoves}
							scoredBonuses={scoredBonuses}
							availableMoves={availableMoves}
							availableBonuses={availableBonuses}
							bonusRelationships={bonusRelationships}
							chipActionsDisabled={isRunLocked}
							isTimedInstanceCounted={countedTimedIds.has(
								scoredMove.id
							)}
						/>
					</Grid>
				))}
		</Grid>
	)
}
const style = {
	position: "absolute" as const,
	top: "50%",
	left: "50%",
	transform: "translate(-50%, -50%)",
	width: "70%",
	height: "80%",
	bgcolor: "background.paper",
	boxShadow: 24,
	p: 4
}
export const calculateNewIndex = (newNumber: number, maxNumber: number) => {
	if (newNumber >= maxNumber) {
		return 0
	} else if (newNumber < 0) {
		return maxNumber - 1
	} else {
		return newNumber
	}
}

// The max across the heat's athletes, since different paddlers in a heat can
// have different run counts.
export const getMaxNumberOfRunsInHeat = (
	heatAthletes: { number_of_runs: number }[]
) => Math.max(...heatAthletes.map((athlete) => athlete.number_of_runs), 1)

// selectedRun is 0-indexed; an athlete may have fewer runs than the heat's max
// (see getMaxNumberOfRunsInHeat), so the currently selected run can be one
// that doesn't exist for them.
export const isRunOutOfRangeForAthlete = (
	selectedRun: number,
	athlete?: { number_of_runs: number }
) =>
	Boolean(athlete?.number_of_runs && selectedRun + 1 > athlete.number_of_runs)
