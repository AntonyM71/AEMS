import Grid from "@mui/material/Grid2"
import MenuItem from "@mui/material/MenuItem"
import Select, { SelectChangeEvent } from "@mui/material/Select"
import TextField from "@mui/material/TextField"
import { AvailableMoveDirections } from "../roles/scribe/Interfaces"

export const SCORE_FIELD_WIDTH = 76

export const EditMove = ({
	moveData,
	setMoveData
}: {
	moveData: MoveData
	setMoveData: (m: MoveData) => void
}) => (
	<>
		<Grid size={2}>
			<TextField
				error={!moveData.name}
				label="Name"
				variant="outlined"
				size="small"
				fullWidth
				data-testid="name-field"
				onChange={(event: React.ChangeEvent<HTMLInputElement>): void =>
					setMoveData({
						...moveData,
						name: event.target.value
					})
				}
				value={moveData.name}
			/>
		</Grid>
		<Grid size={1}>
			<Select
				label="Direction"
				variant="outlined"
				size="small"
				fullWidth
				onChange={(event: SelectChangeEvent<string>): void => {
					const newMoveData = {
						...moveData,
						direction: event.target.value as AvailableMoveDirections
					}
					if (
						event.target.value === "S" ||
						event.target.value === "T"
					) {
						newMoveData.rbScore = 0
					}
					setMoveData(newMoveData)
				}}
				value={moveData.direction}
			>
				<MenuItem value="LR">L/R</MenuItem>
				<MenuItem value="FB">F/B</MenuItem>
				<MenuItem value="S">Single</MenuItem>
				<MenuItem value="T">Timed</MenuItem>
			</Select>
		</Grid>
		<Grid size="auto">
			<TextField
				error={!moveData.flScore.toString()}
				label={moveData.direction === "T" ? "Per second" : "F/L"}
				variant="outlined"
				size="small"
				sx={{ width: SCORE_FIELD_WIDTH }}
				data-testid="fl-field"
				onChange={(event: React.ChangeEvent<HTMLInputElement>): void =>
					setMoveData({
						...moveData,
						flScore: event.target.value as unknown as number
					})
				}
				value={moveData.flScore}
			/>
		</Grid>
		<Grid size="auto">
			<TextField
				error={!moveData.rbScore.toString()}
				label="B/R"
				variant="outlined"
				size="small"
				sx={{ width: SCORE_FIELD_WIDTH }}
				disabled={
					moveData.direction === "S" || moveData.direction === "T"
				}
				onChange={(event: React.ChangeEvent<HTMLInputElement>): void =>
					setMoveData({
						...moveData,
						rbScore: event.target.value as unknown as number
					})
				}
				value={moveData.rbScore}
			/>
		</Grid>
		{moveData.bonuses.map((b, i) => (
			<Grid key={b.id} size="auto">
				<TextField
					error={!moveData.bonuses[i].score.toString()}
					label={`${b.name}`}
					variant="outlined"
					size="small"
					sx={{ width: SCORE_FIELD_WIDTH }}
					data-testid={`${b.name.toLowerCase()}-field`}
					onChange={(
						event: React.ChangeEvent<HTMLInputElement>
					): void => {
						const newMoveData = { ...moveData }
						newMoveData.bonuses[i].score = event.target
							.value as unknown as number

						setMoveData(newMoveData)
					}}
					value={moveData.bonuses[i].score}
				/>
			</Grid>
		))}
	</>
)

export interface MoveData {
	id: string
	name: string
	rbScore: number
	flScore: number
	bonuses: { name: string; id: string; score: number }[]
	direction: AvailableMoveDirections
}

export const checkMoveisValid = (moveData: MoveData): boolean =>
	[
		!!moveData.name,
		!!moveData.direction,
		moveData.flScore.toString(),
		moveData.rbScore.toString(),
		...moveData.bonuses.map((b) => b.score.toString())
	].every((v) => v)
