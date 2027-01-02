import Alert from "@mui/material/Alert"
import Grid from "@mui/material/Grid2"
import { useEffect, useRef } from "react"
import { useDispatch, useSelector } from "react-redux"
import { v7 as uuidv7 } from "uuid"
import { serverClock } from "../../../utils/serverClock"
import {
	getSelectedHeat,
	updateNumberOfRuns
} from "../../../redux/atoms/competitions"
import {
	getCurrentPaddlerIndex,
	getMysteryMultiplier,
	getScoredBonuses,
	getScoredMoves,
	getSelectedRun,
	updateScoredMovesAndBonuses
} from "../../../redux/atoms/scoring"
import {
	PydanticScoredBonuses,
	PydanticScoredMoves,
	useGetAthleteMovesAndBonusesGetAthleteMovesAndBonusesHeatIdAthleteIdRunNumberGetQuery,
	useGetHeatInfoGetHeatInfoHeatIdGetQuery,
	useGetManyAvailablemovesGetQuery,
	useUpdateAthleteScoreAddUpdateAthleteScoreHeatIdAthleteIdRunNumberJudgeIdPostMutation
} from "../../../redux/services/aemsApi"
import { useRunStatusStreamQuery } from "../../../redux/services/streamingApi"
import { ChiefJudgeMismatchBanner } from "./ChiefJudgeMismatchBanner"
import { InfoBar, isRunOutOfRangeForAthlete } from "./InfoBar"
import {
	convertListToScoredBonusType,
	convertListToScoredMovesType,
	movesType,
	scoredBonusType,
	scoredMovesType
} from "./Interfaces"
import { MoveCard } from "./MoveCard"

// eslint-disable-next-line complexity
const Scribe = ({ scribeNumber }: { scribeNumber: string }) => {
	const dispatch = useDispatch()
	// Set by the load effect so the submit effect it triggers doesn't echo
	// freshly-loaded server data straight back to the server.
	const skipSubmitForHydration = useRef(false)
	const scoredMoves = useSelector(getScoredMoves)
	const scoredBonuses = useSelector(getScoredBonuses)
	const mysteryMultiplier = useSelector(getMysteryMultiplier)
	const selectedHeat = useSelector(getSelectedHeat)
	const selectedRun = useSelector(getSelectedRun)
	const currentPaddlerIndex = useSelector(getCurrentPaddlerIndex)
	const setNumberOfRuns = (n: number) => dispatch(updateNumberOfRuns(n))

	const { data: athleteData } = useGetHeatInfoGetHeatInfoHeatIdGetQuery(
		{
			heatId: selectedHeat
		},
		{ skip: !selectedHeat }
	)

	const currentAthleteId =
		athleteData?.[currentPaddlerIndex]?.athlete_id ?? ""
	const isRunOutOfRange = isRunOutOfRangeForAthlete(
		selectedRun,
		athleteData?.[currentPaddlerIndex]
	)

	const { data: runStatus, isFetching: isRunStatusFetching } =
		useRunStatusStreamQuery(
			{
				heatId: selectedHeat,
				athleteId: currentAthleteId,
				runNumber: selectedRun
			},
			{
				skip: !selectedHeat || !currentAthleteId
			}
		)
	const setScoredMovesAndBonuses = (
		movesList: scoredMovesType[],
		bonusList: scoredBonusType[],
		multiplier?: number
	): void => {
		dispatch(
			updateScoredMovesAndBonuses({
				moves: movesList,
				bonuses: bonusList,
				mysteryMultiplier: multiplier
			})
		)
	}

	const athletes = useGetHeatInfoGetHeatInfoHeatIdGetQuery(
		{
			heatId: selectedHeat
		},
		{ skip: !selectedHeat }
	)

	useEffect(() => {
		if (athletes?.data) {
			setNumberOfRuns(
				Math.max(...athletes.data.map((a) => a.number_of_runs), 1)
			)
		}
	}, [
		dispatch,
		athleteData?.[currentPaddlerIndex]?.athlete_id,
		athletes.data
	])
	const [addUpdateMovesAndBonuses] =
		useUpdateAthleteScoreAddUpdateAthleteScoreHeatIdAthleteIdRunNumberJudgeIdPostMutation()
	const submitScores = () => {
		if (athleteData) {
			const formattedScoredMoves: PydanticScoredMoves[] = scoredMoves.map(
				(m: scoredMovesType) => ({ ...m, move_id: m.moveId })
			)
			const formattedScoredBonuses: PydanticScoredBonuses[] =
				scoredBonuses.map((b: scoredBonusType) => ({
					...b,
					move_id: b.moveId,
					bonus_id: b.bonusId
				}))

			void addUpdateMovesAndBonuses({
				heatId: selectedHeat,
				athleteId: athleteData?.[currentPaddlerIndex]?.athlete_id ?? "",
				runNumber: selectedRun.toString(),
				phaseId: athleteData[currentPaddlerIndex].phase_id,
				judgeId: scribeNumber,
				addUpdateScoredMovesRequest: {
					moves: formattedScoredMoves,
					bonuses: formattedScoredBonuses,
					// 1.0 is the same as no depth, so it clears the stored one
					mystery_multiplier:
						mysteryMultiplier === 1 ? null : mysteryMultiplier,
					request_id: uuidv7({ msecs: serverClock.correctedNow() })
				}
			})
		}
	}
	useEffect(() => {
		if (skipSubmitForHydration.current) {
			skipSubmitForHydration.current = false

			return
		}
		if (
			!isMoveAndBonusFetching &&
			!athletes.isFetching &&
			!isRunStatusFetching &&
			!runStatus?.locked &&
			!isRunOutOfRange
		) {
			submitScores()
		}
	}, [scoredMoves, scoredBonuses, mysteryMultiplier])

	const {
		currentData: moveAndBonusdata,

		isFetching: isMoveAndBonusFetching
	} =
		useGetAthleteMovesAndBonusesGetAthleteMovesAndBonusesHeatIdAthleteIdRunNumberGetQuery(
			{
				runNumber: selectedRun,
				athleteId: athleteData?.[currentPaddlerIndex]?.athlete_id ?? "",
				judgeId: scribeNumber,
				heatId: selectedHeat
			},
			{
				skip: !athleteData,
				refetchOnMountOrArgChange: true
			}
		)

	useEffect(() => {
		if (!isMoveAndBonusFetching) {
			skipSubmitForHydration.current = true
			setScoredMovesAndBonuses(
				convertListToScoredMovesType(moveAndBonusdata?.moves ?? []),
				convertListToScoredBonusType(moveAndBonusdata?.bonuses ?? []),
				moveAndBonusdata?.mystery_multipliers?.[scribeNumber]
			)
		}
	}, [moveAndBonusdata])

	const availableMoves = useGetManyAvailablemovesGetQuery(
		{
			sheetIdList: [athleteData?.[currentPaddlerIndex]?.scoresheet ?? ""]
		},
		{
			skip: !athleteData?.[currentPaddlerIndex]?.scoresheet,
			refetchOnReconnect: true
		}
	)

	if (athleteData?.[currentPaddlerIndex]?.athlete_id) {
		const isMoveEntryDisabled =
			(runStatus?.locked ?? false) || isRunOutOfRange

		return (
			<Grid container spacing={1}>
				<Grid size={7}>
					<ChiefJudgeMismatchBanner />
					{runStatus?.locked && (
						<Alert
							severity="info"
							variant="filled"
							sx={{ marginBottom: "0.5em" }}
						>
							Run has been locked by chief judge
						</Alert>
					)}
					{isRunOutOfRange && (
						<Alert
							severity="error"
							variant="filled"
							sx={{ marginBottom: "0.5em" }}
						>
							Invalid run:{" "}
							{athleteData[currentPaddlerIndex].first_name}{" "}
							{athleteData[currentPaddlerIndex].last_name} is only
							scored for{" "}
							{athleteData[currentPaddlerIndex].number_of_runs}{" "}
							run(s). Select a valid run before scoring.
						</Alert>
					)}
					<Grid container spacing={1}>
						{availableMoves.data?.map((move) => (
							<Grid
								key={move.id}
								size={move.direction === "T" ? 6 : 3}
							>
								<MoveCard
									key={move.id}
									move={move as movesType}
									isRunLocked={isMoveEntryDisabled}
								/>
							</Grid>
						))}
					</Grid>
				</Grid>
				<Grid size={5}>
					<InfoBar
						paddlerInfo={{
							id:
								athleteData?.[currentPaddlerIndex]
									?.athlete_id ?? "",
							first_name:
								athleteData?.[currentPaddlerIndex]
									?.first_name ?? "",
							last_name:
								athleteData?.[currentPaddlerIndex]?.last_name ??
								"",
							bib: athleteData?.[currentPaddlerIndex]?.bib ?? "",
							scoresheet:
								athleteData?.[currentPaddlerIndex]
									?.scoresheet ?? "",
							affiliation:
								athleteData?.[currentPaddlerIndex]
									?.affiliation ?? ""
						}}
						data-testid={"infobar"}
						availableMoves={availableMoves.data as movesType[]}
						isFetchingScoredMoves={isMoveAndBonusFetching}
						isRunLocked={isMoveEntryDisabled}
					/>
				</Grid>
			</Grid>
		)
	}

	return <h4>Couldn't get current athlete</h4>
}

export default Scribe
