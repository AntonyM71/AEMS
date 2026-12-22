import Alert from "@mui/material/Alert"
import AlertTitle from "@mui/material/AlertTitle"
import Button from "@mui/material/Button"
import { useDispatch, useSelector } from "react-redux"
import {
	getSelectedHeat,
	updateSelectedCompetition,
	updateSelectedHeat
} from "../../../redux/atoms/competitions"
import {
	getCurrentPaddlerIndex,
	getSelectedRun,
	updatePaddlerAndRun
} from "../../../redux/atoms/scoring"
import { useGetHeatInfoGetHeatInfoHeatIdGetQuery } from "../../../redux/services/aemsApi"
import { useChiefJudgePositionStreamQuery } from "../../../redux/services/streamingApi"
import { ChiefJudgePosition } from "../../Interfaces"

interface Named {
	first_name: string
	last_name: string
}

const useJumpToChiefJudge = (
	chiefJudge: ChiefJudgePosition,
	isDifferentHeat: boolean
) => {
	const dispatch = useDispatch()
	const { currentData: chiefJudgeHeatAthletes } =
		useGetHeatInfoGetHeatInfoHeatIdGetQuery({ heatId: chiefJudge.heatId })
	const chiefJudgeAthleteIndex =
		chiefJudgeHeatAthletes?.findIndex(
			(a) => a.athlete_id === chiefJudge.athlete.id
		) ?? -1

	const jump = () => {
		if (isDifferentHeat) {
			dispatch(updateSelectedCompetition(chiefJudge.competitionId))
			dispatch(updateSelectedHeat(chiefJudge.heatId))
		}
		dispatch(
			updatePaddlerAndRun({
				paddler: chiefJudgeAthleteIndex,
				run: chiefJudge.runNumber
			})
		)
	}

	return { canJump: chiefJudgeAthleteIndex >= 0, jump }
}

const fullName = (athlete: Named) =>
	`${athlete.first_name} ${athlete.last_name}`

const MismatchText = ({
	chiefJudge,
	isDifferentHeat,
	myAthlete,
	selectedRun
}: {
	chiefJudge: ChiefJudgePosition
	isDifferentHeat: boolean
	myAthlete: Named | undefined
	selectedRun: number
}) => {
	if (isDifferentHeat) {
		return <AlertTitle>Chief judge is scoring a different heat</AlertTitle>
	}

	return (
		<>
			<AlertTitle>
				{`Chief judge is on ${fullName(chiefJudge.athlete)}, run ${
					chiefJudge.runNumber + 1
				}`}
			</AlertTitle>
			{myAthlete &&
				`You are scoring ${fullName(myAthlete)}, run ${
					selectedRun + 1
				}`}
		</>
	)
}

const MismatchAlert = ({ chiefJudge }: { chiefJudge: ChiefJudgePosition }) => {
	const selectedHeat = useSelector(getSelectedHeat)
	const selectedRun = useSelector(getSelectedRun)
	const currentPaddlerIndex = useSelector(getCurrentPaddlerIndex)
	// currentData, not data: data keeps the previous heat's roster while a new
	// heat loads, which would pair the new heat with the wrong athletes.
	const { currentData: athletes } = useGetHeatInfoGetHeatInfoHeatIdGetQuery(
		{ heatId: selectedHeat },
		{ skip: !selectedHeat }
	)
	const isDifferentHeat = chiefJudge.heatId !== selectedHeat
	const { canJump, jump } = useJumpToChiefJudge(chiefJudge, isDifferentHeat)

	const myAthlete = athletes?.[currentPaddlerIndex]
	const isMismatched =
		isDifferentHeat ||
		myAthlete?.athlete_id !== chiefJudge.athlete.id ||
		selectedRun !== chiefJudge.runNumber

	if (!athletes || !isMismatched) {
		return null
	}

	return (
		<Alert
			severity="error"
			variant="filled"
			data-testid="chief-judge-mismatch-banner"
			sx={{ marginBottom: "0.5em" }}
			action={
				<Button
					color="inherit"
					variant="outlined"
					size="small"
					disabled={!canJump}
					onClick={jump}
				>
					{isDifferentHeat
						? "Switch heat"
						: "Go to chief judge's run"}
				</Button>
			}
		>
			<MismatchText
				chiefJudge={chiefJudge}
				isDifferentHeat={isDifferentHeat}
				myAthlete={myAthlete}
				selectedRun={selectedRun}
			/>
		</Alert>
	)
}

/**
 * Warns the scribe when their heat, athlete or run differs from the chief
 * judge's, and offers a one-tap jump to the chief judge's position.
 */
export const ChiefJudgeMismatchBanner = () => {
	const { data: chiefJudge } = useChiefJudgePositionStreamQuery()

	return chiefJudge ? <MismatchAlert chiefJudge={chiefJudge} /> : null
}
