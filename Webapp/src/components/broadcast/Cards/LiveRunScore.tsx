import { Variant } from "@mui/material/styles/createTypography"
import { useMemo } from "react"
import {
	useGetHeatPhasesGetHeatInfoHeatIdPhaseGetQuery,
	useGetManyAvailablebonusesGetQuery,
	useGetManyAvailablemovesGetQuery
} from "../../../redux/services/aemsApi"
import {
	useAthleteMovesAndBonusesStreamQuery,
	useRunStatusStreamQuery
} from "../../../redux/services/streamingApi"
import { judgeRunScores } from "../../../utils/judgeRunScores"
import { OverlayControlState } from "../../Interfaces"
import { FinalScore } from "../../roles/chiefJudge/FinalScore"
import { AvailableBonusType } from "../../roles/scribe/InfoBar/ScoredMove"
import { movesType } from "../../roles/scribe/Interfaces"
/** Every judge's live score for the selected athlete's run, with its locked
 * and did-not-start status, kept current from the score streams. */
export const useLiveRunScore = (overlayControlState: OverlayControlState) => {
	const { selectedHeat, selectedRun } = overlayControlState
	const selectedAthlete = overlayControlState.selectedAthlete
	const scoresheet = selectedAthlete?.scoresheet
	const selectedAthleteId = selectedAthlete?.id ?? ""
	const sheetIdList = [scoresheet ?? ""]
	const canQuery = Boolean(selectedHeat && selectedAthleteId)

	const availableMoves = useGetManyAvailablemovesGetQuery(
		{ sheetIdList },
		{ skip: !scoresheet }
	)
	const availableBonuses = useGetManyAvailablebonusesGetQuery(
		{ sheetIdList },
		{ skip: !scoresheet }
	)
	const { data: phaseData } = useGetHeatPhasesGetHeatInfoHeatIdPhaseGetQuery(
		{ heatId: selectedHeat },
		{ skip: !selectedHeat }
	)
	const maxJudges = Math.max(
		...(phaseData ?? []).map((p) => p.number_of_judges),
		1
	)

	const streamArgs = {
		heatId: selectedHeat,
		athleteId: selectedAthleteId,
		runNumber: selectedRun
	}
	const { currentData: streamMoveData } =
		useAthleteMovesAndBonusesStreamQuery(streamArgs, { skip: !canQuery })
	const { currentData: runStatus } = useRunStatusStreamQuery(streamArgs, {
		skip: !canQuery
	})

	const { allJudgeScores } = useMemo(
		() =>
			judgeRunScores(
				maxJudges,
				streamMoveData,
				(availableMoves.data ?? []) as movesType[],
				(availableBonuses.data ?? []) as AvailableBonusType[]
			),
		[streamMoveData, maxJudges, availableMoves.data, availableBonuses.data]
	)

	const status = runStatus ?? { locked: false, did_not_start: false }

	return {
		allJudgeScores,
		locked: status.locked,
		didNotStart: status.did_not_start
	}
}

export const SubscribedFinalScore = ({
	overlayControlState,
	textSize = "h5"
}: {
	overlayControlState: OverlayControlState
	textSize?: Variant
}) => {
	const { allJudgeScores, locked, didNotStart } =
		useLiveRunScore(overlayControlState)

	return (
		<FinalScore
			allJudgeScores={allJudgeScores}
			locked={locked}
			did_not_start={didNotStart}
			textSize={textSize}
			direction="row"
		/>
	)
}
