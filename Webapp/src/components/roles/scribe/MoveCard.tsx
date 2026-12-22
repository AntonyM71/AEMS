import Button from "@mui/material/Button"
import Grid from "@mui/material/Grid2"
import Paper from "@mui/material/Paper"
import Typography from "@mui/material/Typography"
import React, { useEffect, useRef, useState } from "react"

import { useDispatch, useSelector } from "react-redux"
import { v4 as uuidv4 } from "uuid"
import {
	getCurrentPaddlerIndex,
	getScoredMoves,
	getSelectedRun,
	updateCurrentMove,
	updateScoredMoves
} from "../../../redux/atoms/scoring"
import { aemsApi } from "../../../redux/services/aemsApi"
import { MovePropsType, addScoredMoveType, scoredMovesType } from "./Interfaces"

const { usePrefetch } = aemsApi

// Compact so large scoresheets (e.g. ICF2026) fit on a tablet without overflowing.
const directionButtons = {
	LR: [
		{ label: "L", dir: "L", tid: "l" },
		{ label: "R", dir: "R", tid: "r" }
	],
	FB: [
		{ label: "F", dir: "F", tid: "f" },
		{ label: "B", dir: "B", tid: "b" }
	],
	S: [{ label: "Single", dir: "S", tid: "lf" }]
} as const

const HOLD_DISPLAY_INTERVAL_MS = 100
export const MAX_TIMED_SECONDS = 60

// Holding the button times how long the paddler is under; releasing adds a scored
// instance carrying the whole seconds held, capped at the server's limit. Pointer
// capture keeps the hold alive when a finger drifts off the button. A hold that
// can no longer be valid (lost capture or focus, cancelled pointer, locked run,
// different paddler or run) records nothing.
const TimedMoveCard = ({ move, isRunLocked }: MovePropsType) => {
	const dispatch = useDispatch()
	const scoredMovesList = useSelector(getScoredMoves)
	const paddlerIndex = useSelector(getCurrentPaddlerIndex)
	const selectedRun = useSelector(getSelectedRun)
	const heldSince = useRef<number | null>(null)
	const ticker = useRef<ReturnType<typeof setInterval> | null>(null)
	const [heldMs, setHeldMs] = useState(0)
	const [isHeld, setIsHeld] = useState(false)

	const cancelHold = () => {
		heldSince.current = null
		if (ticker.current) {
			clearInterval(ticker.current)
		}
		setIsHeld(false)
		setHeldMs(0)
	}

	useEffect(() => {
		if (isRunLocked) {
			cancelHold()
		}
	}, [isRunLocked])

	useEffect(() => cancelHold, [paddlerIndex, selectedRun])

	const startHold = () => {
		if (isRunLocked || heldSince.current !== null) {
			return
		}
		heldSince.current = Date.now()
		setIsHeld(true)
		setHeldMs(0)
		ticker.current = setInterval(
			() => setHeldMs(Date.now() - (heldSince.current ?? Date.now())),
			HOLD_DISPLAY_INTERVAL_MS
		)
	}

	const endHold = () => {
		if (heldSince.current === null) {
			return
		}
		const seconds = Math.min(
			MAX_TIMED_SECONDS,
			Math.floor((Date.now() - heldSince.current) / 1000)
		)
		cancelHold()
		const newMoveId = uuidv4()
		dispatch(
			updateScoredMoves([
				...scoredMovesList,
				{ id: newMoveId, moveId: move.id, direction: "T", seconds }
			])
		)
		dispatch(updateCurrentMove(newMoveId))
	}

	return (
		<Paper>
			<Typography
				align="center"
				sx={{ fontSize: "0.85rem", fontWeight: 500, py: "4px" }}
			>
				{move.name}
			</Typography>
			<Button
				variant="contained"
				color={isHeld ? "secondary" : "primary"}
				size="small"
				fullWidth
				disabled={isRunLocked}
				data-testid={`hold-${move.id}`}
				onPointerDown={(e) => {
					e.currentTarget.setPointerCapture?.(e.pointerId)
					startHold()
				}}
				onPointerUp={endHold}
				onPointerCancel={cancelHold}
				onLostPointerCapture={cancelHold}
				onBlur={cancelHold}
				onKeyDown={(e) => {
					if ((e.key === " " || e.key === "Enter") && !e.repeat) {
						startHold()
					}
				}}
				onKeyUp={(e) => {
					if (e.key === " " || e.key === "Enter") {
						endHold()
					}
				}}
				sx={{
					py: "4px",
					px: "6px",
					fontSize: "0.9rem",
					lineHeight: 1.4,
					textTransform: "none",
					justifyContent: "space-between",
					touchAction: "none",
					userSelect: "none"
				}}
			>
				<span>{isHeld ? "Under…" : "Hold while under"}</span>
				<b data-testid={`held-${move.id}`}>
					{(heldMs / 1000).toFixed(1)}
				</b>
			</Button>
		</Paper>
	)
}

export const MoveCard = React.memo((props: MovePropsType) => {
	const prefetchAvailableMoves = usePrefetch("getManyAvailablemovesGet")
	const prefetchAvailableBonuses = usePrefetch("getManyAvailablebonusesGet")
	const dispatch = useDispatch()
	const setScoredMoves = (newMoves: scoredMovesType[]) =>
		dispatch(updateScoredMoves(newMoves))
	const setCurrentMove = (newMove: string) =>
		dispatch(updateCurrentMove(newMove))
	useEffect(() => {
		try {
			prefetchAvailableMoves({
				idList: [props.move.id]
			})
			prefetchAvailableBonuses({
				moveIdList: [props.move.id]
			})
			// eslint-disable-next-line @typescript-eslint/no-unused-vars
		} catch (err) {
			// It doesn't matter if this fails, as the data will be when the scoredmovecard mounts
		}
	}, [])
	const scoredMovesList = useSelector(getScoredMoves)

	if (props.move.direction === "T") {
		return <TimedMoveCard {...props} />
	}

	const addScoredMove: addScoredMoveType = (id, direction) => {
		const newMoveId = uuidv4()
		setScoredMoves([
			...scoredMovesList,
			{ id: newMoveId, moveId: id, direction }
		])
		setCurrentMove(newMoveId)
	}

	return (
		<Paper>
			<Typography
				align="center"
				sx={{
					fontSize: "0.85rem",
					lineHeight: 1.25,
					fontWeight: 500,
					py: "4px"
				}}
			>
				{props.move.name}
			</Typography>
			<div className="moveButton">
				<Grid container alignItems="stretch" justifyContent="center">
					{directionButtons[props.move.direction].map(
						({ label, dir, tid }, i) => (
							<Grid key={tid} sx={{ padding: "2px" }} size={6}>
								<Button
									variant="contained"
									size="small"
									fullWidth
									aria-label={`button${i + 1}`}
									disabled={props.isRunLocked}
									color={i === 0 ? "primary" : "secondary"}
									onClick={() =>
										addScoredMove(props.move.id, dir)
									}
									sx={{
										minWidth: 0,
										py: "4px",
										px: "6px",
										fontSize: "0.9rem",
										lineHeight: 1.4
									}}
									data-testid={`button-${props.move.id}-${tid}`}
								>
									{label}
								</Button>
							</Grid>
						)
					)}
				</Grid>
			</div>
		</Paper>
	)
})
