import { useEffect } from "react"
import {
	useEmitChiefJudgePositionMutation,
	useChiefJudgeSelectionRequestStreamQuery
} from "../../../redux/services/streamingApi"
import { ChiefJudgePosition } from "../../Interfaces"

/** Also re-publishes whenever a display asks. Pass undefined to publish nothing. */
const usePublishChiefJudgePosition = (
	position: ChiefJudgePosition | undefined
): void => {
	const { data: requestCount } = useChiefJudgeSelectionRequestStreamQuery(
		undefined,
		{ skip: !position }
	)
	const [emitChiefJudgePosition] = useEmitChiefJudgePositionMutation()

	useEffect(() => {
		if (position) {
			void emitChiefJudgePosition(position)
		}
	}, [position, requestCount, emitChiefJudgePosition])
}

export default usePublishChiefJudgePosition
