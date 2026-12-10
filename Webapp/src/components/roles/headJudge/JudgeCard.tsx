import Grid from "@mui/material/Grid2"
import Paper from "@mui/material/Paper"
import Skeleton from "@mui/material/Skeleton"
import Typography from "@mui/material/Typography"
import {
	ScoredMovesAndBonusesResponse,
	useGetManyAvailablebonusesGetQuery,
	useGetManyAvailablemovesGetQuery
} from "../../../redux/services/aemsApi"
import { calculateSingleJudgeRunScore } from "../../../utils/scoringUtils"
import { AthleteInfo, CurrentScore } from "../scribe/InfoBar"
import ScoredMove, { AvailableBonusType } from "../scribe/InfoBar/ScoredMove"
import { useUsesMysteryMultiplier } from "../scribe/useUsesMysteryMultiplier"
import {
	convertListToScoredBonusType,
	convertListToScoredMovesType,
	movesType,
	scoredMovesType
} from "../scribe/Interfaces"

interface JudgeCardProps {
	judge: number
	selectedAthlete: AthleteInfo
	moveAndBonusData: ScoredMovesAndBonusesResponse
	currentScore: number
}

// The sum before the judge's depth is applied, shown beside the multiplied total.
const depthBreakdown = (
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

export const JudgeCard = ({
	judge,
	selectedAthlete,
	currentScore,
	moveAndBonusData
}: JudgeCardProps) => {
	const availableBonuses = useGetManyAvailablebonusesGetQuery(
		{
			sheetIdList: [selectedAthlete.scoresheet ?? ""]
		},
		{ skip: !selectedAthlete?.scoresheet, refetchOnReconnect: true }
	)
	const availableMoves = useGetManyAvailablemovesGetQuery(
		{
			sheetIdList: [selectedAthlete?.scoresheet ?? ""]
		},
		{ skip: !selectedAthlete?.scoresheet, refetchOnReconnect: true }
	)

	const usesMysteryMultiplier = useUsesMysteryMultiplier(
		selectedAthlete.scoresheet
	)

	const scoredMoves = convertListToScoredMovesType(
		moveAndBonusData?.moves ?? []
	)
	if (availableMoves.isSuccess && availableBonuses.isSuccess) {
		const depth = depthBreakdown(
			usesMysteryMultiplier,
			judge,
			scoredMoves,
			moveAndBonusData,
			availableMoves.data as movesType[],
			availableBonuses.data
		)

		return (
			<Grid container spacing={1} alignItems={"stretch"}>
				<Grid size={6}>
					<Paper
						sx={{
							padding: "1em",
							height: "100%"
						}}
					>
						<Typography>{`Judge: ${judge}`}</Typography>
					</Paper>
				</Grid>
				<Grid size={6}>
					<CurrentScore
						currentScore={currentScore}
						multiplication={depth}
					/>
				</Grid>

				{[...scoredMoves] // put these into a new array so that reverse works
					.reverse()
					.map((scoredMove) => (
						<Grid key={scoredMove.id} size={12}>
							<ScoredMove
								key={scoredMove.id}
								scoredMove={scoredMove}
								scoredMovesList={scoredMoves}
								scoredBonuses={convertListToScoredBonusType(
									moveAndBonusData.bonuses
								)}
								availableMoves={
									availableMoves.data as movesType[]
								}
								availableBonuses={availableBonuses.data}
								chipActionsDisabled={true}
							/>
						</Grid>
					))}
			</Grid>
		)
	}

	return <Skeleton />
}
