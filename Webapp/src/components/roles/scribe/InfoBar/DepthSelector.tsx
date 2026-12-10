import Button from "@mui/material/Button"
import Paper from "@mui/material/Paper"
import Typography from "@mui/material/Typography"
import { useDispatch, useSelector } from "react-redux"
import {
	getMysteryMultiplier,
	updateMysteryMultiplier
} from "../../../../redux/atoms/scoring"

export const MYSTERY_DEPTHS = [
	{ value: 1, name: "No mystery", short: "None" },
	{ value: 1.2, name: "Boat under", short: "Boat" },
	{ value: 1.4, name: "Waist under", short: "Waist" },
	{ value: 1.6, name: "Chest under", short: "Chest" },
	{ value: 1.8, name: "Shoulders under", short: "Shoulders" },
	{ value: 2, name: "Head under", short: "Head" }
]

const MIN_DEPTH = 1
const MAX_DEPTH = 2

const nudge = (value: number, tenths: number): number =>
	Math.round((value + tenths / 10) * 10) / 10

export const DepthSelector = ({ disabled }: { disabled?: boolean }) => {
	const dispatch = useDispatch()
	const depth = useSelector(getMysteryMultiplier)
	const named = MYSTERY_DEPTHS.find((d) => d.value === depth)
	const setDepth = (value: number) => dispatch(updateMysteryMultiplier(value))

	return (
		<Paper sx={{ padding: "0.5em" }} data-testid="depth-selector">
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "baseline"
				}}
			>
				<Typography variant="body2" color="text.secondary">
					Deepest mystery this run
				</Typography>
				<Typography variant="body2" data-testid="depth-name">
					{named?.name ?? `Between depths (${depth.toFixed(1)})`}
				</Typography>
			</div>
			<div
				style={{
					display: "grid",
					gridTemplateColumns: "repeat(3, 1fr)",
					gap: "4px",
					marginTop: "4px"
				}}
			>
				{MYSTERY_DEPTHS.map((d) => (
					<Button
						key={d.value}
						variant="contained"
						color={d.value === depth ? "secondary" : "primary"}
						size="small"
						aria-pressed={d.value === depth}
						data-testid={`depth-${d.value.toFixed(1)}`}
						disabled={disabled}
						onClick={() => setDepth(d.value)}
						sx={{
							minWidth: 0,
							textTransform: "none"
						}}
					>
						{d.short}
					</Button>
				))}
			</div>
			<div style={{ display: "flex", gap: "4px", marginTop: "4px" }}>
				<Button
					variant="contained"
					color="primary"
					size="small"
					fullWidth
					aria-label="0.1 shallower"
					data-testid="depth-down"
					disabled={disabled || depth <= MIN_DEPTH}
					onClick={() => setDepth(nudge(depth, -1))}
				>
					− 0.1
				</Button>
				<Button
					variant="contained"
					color="primary"
					size="small"
					fullWidth
					aria-label="0.1 deeper"
					data-testid="depth-up"
					disabled={disabled || depth >= MAX_DEPTH}
					onClick={() => setDepth(nudge(depth, 1))}
				>
					+ 0.1
				</Button>
			</div>
		</Paper>
	)
}
