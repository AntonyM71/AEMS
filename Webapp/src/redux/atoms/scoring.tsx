import { createAction, createReducer } from "@reduxjs/toolkit"
import {
	movesType,
	scoredBonusType,
	scoredMovesType
} from "../../components/roles/scribe/Interfaces"
import { RootState } from "../store"

export interface ScoringStateType {
	selectedPaddler: number
	selectedRun: number

	scoredMoves: scoredMovesType[]
	scoredBonuses: scoredBonusType[]
	mysteryMultiplier: number
	currentMove: string
	userRole: string
}

export const scoringInitialState: ScoringStateType = {
	selectedPaddler: 0,
	selectedRun: 0,

	scoredMoves: [],
	scoredBonuses: [],
	mysteryMultiplier: 1,
	currentMove: "",
	userRole: ""
}
export const updateCurrentMove = createAction<string>("currentMove")
export const updateUserRole = createAction<string>("userRole")

export const updateScoredMoves =
	createAction<scoredMovesType[]>("updateScoredMoves")
export const updateScoredBonuses = createAction<scoredBonusType[]>(
	"updateScoredBonuses"
)
// An omitted mysteryMultiplier resets to 1, so a run loaded without a recorded
// depth never inherits the previous run's.
export const updateScoredMovesAndBonuses = createAction<{
	moves: scoredMovesType[]
	bonuses: scoredBonusType[]
	mysteryMultiplier?: number
}>("updateScoredMovesAndBonuses")
export const updateMysteryMultiplier = createAction<number>(
	"updateMysteryMultiplier"
)
export const updateAvailableMoves = createAction<movesType[]>(
	"updateAvailableMoves"
)
export const updatePaddler = createAction<number>("updatePaddler")
export const updateRun = createAction<number>("updateRun")
export const updatePaddlerAndRun = createAction<{
	paddler: number
	run: number
}>("updatePaddlerAndRun")

export const scoringReducer = createReducer(scoringInitialState, (builder) => {
	builder
		.addCase(updatePaddler, (state, action) => {
			// "mutate" the array by calling push()
			state.selectedPaddler = action.payload
		})
		.addCase(updateRun, (state, action) => {
			// "mutate" the array by calling push()
			state.selectedRun = action.payload
		})
		.addCase(updatePaddlerAndRun, (state, action) => {
			state.selectedPaddler = action.payload.paddler
			state.selectedRun = action.payload.run
		})
		.addCase(updateScoredMovesAndBonuses, (state, action) => {
			state.scoredBonuses = action.payload.bonuses
			state.scoredMoves = action.payload.moves
			state.mysteryMultiplier = action.payload.mysteryMultiplier ?? 1
		})
		.addCase(updateMysteryMultiplier, (state, action) => {
			state.mysteryMultiplier = action.payload
		})
		.addCase(updateScoredMoves, (state, action) => {
			// "mutate" the array by calling push()
			state.scoredMoves = action.payload
		})
		.addCase(updateScoredBonuses, (state, action) => {
			// "mutate" the array by calling push()
			state.scoredBonuses = action.payload
		})
		.addCase(updateCurrentMove, (state, action) => {
			// "mutate" the array by calling push()
			state.currentMove = action.payload
		})
		.addCase(updateUserRole, (state, action) => {
			// "mutate" the array by calling push()
			state.userRole = action.payload
		})
})

export const getScoredMoves = (state: RootState) => state.score.scoredMoves
export const getScoredBonuses = (state: RootState) => state.score.scoredBonuses
export const getMysteryMultiplier = (state: RootState) =>
	state.score.mysteryMultiplier

export const getCurrentPaddlerIndex = (state: RootState) =>
	state.score.selectedPaddler
export const getSelectedRun = (state: RootState) => state.score.selectedRun

export const getUserRole = (state: RootState) => state.score.userRole
