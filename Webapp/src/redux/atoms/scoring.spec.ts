import {
	scoringInitialState,
	scoringReducer,
	updateMysteryMultiplier,
	updateScoredMovesAndBonuses
} from "./scoring"

describe("the scoring slice's mystery multiplier", () => {
	it("starts at 1", () => {
		expect(scoringInitialState.mysteryMultiplier).toBe(1)
	})

	it("is set by loading a run that recorded one", () => {
		const state = scoringReducer(
			scoringInitialState,
			updateScoredMovesAndBonuses({
				moves: [],
				bonuses: [],
				mysteryMultiplier: 1.6
			})
		)

		expect(state.mysteryMultiplier).toBe(1.6)
	})

	it("falls back to 1 when the loaded run recorded none", () => {
		const depthSelected = scoringReducer(
			scoringInitialState,
			updateMysteryMultiplier(1.8)
		)

		const state = scoringReducer(
			depthSelected,
			updateScoredMovesAndBonuses({ moves: [], bonuses: [] })
		)

		expect(state.mysteryMultiplier).toBe(1)
	})
})
