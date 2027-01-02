import { useMemo } from "react"
import {
	useBroadcastControlStreamQuery,
	useChiefJudgePositionStreamQuery
} from "../../redux/services/streamingApi"
import {
	defaultOverlayControllerState,
	OverlayControlState
} from "../Interfaces"

/**
 * The control state a display page renders: the relayed broadcast_control
 * state, with competition, heat, athlete and run taken from the chief judge's
 * position while the controller has `followChiefJudge` on.
 */
const useDisplayedOverlayState = (): OverlayControlState => {
	const { data: controlState = defaultOverlayControllerState } =
		useBroadcastControlStreamQuery()
	const { data: chiefJudgePosition } = useChiefJudgePositionStreamQuery(
		undefined,
		{ skip: !controlState.followChiefJudge }
	)

	return useMemo(
		() =>
			controlState.followChiefJudge && chiefJudgePosition
				? {
						...controlState,
						selectedCompetition: chiefJudgePosition.competitionId,
						selectedHeat: chiefJudgePosition.heatId,
						selectedAthlete: chiefJudgePosition.athlete,
						selectedRun: chiefJudgePosition.runNumber
				  }
				: controlState,
		[controlState, chiefJudgePosition]
	)
}

export default useDisplayedOverlayState
