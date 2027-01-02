import { fireEvent, screen, waitFor } from "@testing-library/react"
import { EnhancedStore } from "@reduxjs/toolkit"
import toast from "react-hot-toast"
import { PydanticBonusRelationship } from "../../../../../redux/services/aemsApi"
import { RootState } from "../../../../../redux/store"
import { renderWithProviders } from "../../../../../testUtils"
import {
	directionType,
	scoredBonusType,
	scoredMovesType
} from "../../Interfaces"
import ScoredMove, { AvailableBonusType } from "../ScoredMove"
import { movesType } from "../../../scribe/Interfaces"

const mockScoredMove: scoredMovesType = {
	id: "scored-move-1",
	moveId: "test-move-1",
	direction: "L" as directionType
}

const mockScoredMovesList: scoredMovesType[] = [mockScoredMove]

const mockScoredBonuses: scoredBonusType[] = [
	{
		id: "bonus-1",
		moveId: "scored-move-1",
		bonusId: "available-bonus-1"
	}
]

const mockAvailableMoves: movesType[] = [
	{
		id: "test-move-1",
		name: "Test Move",
		fl_score: 10,
		rb_score: 20,
		direction: "LR"
	}
]

describe("ScoredMove", () => {
	it("renders move details correctly", async () => {
		renderWithProviders(
			<ScoredMove
				scoredMove={mockScoredMove}
				scoredMovesList={mockScoredMovesList}
				scoredBonuses={mockScoredBonuses}
				availableMoves={mockAvailableMoves}
				availableBonuses={[]}
			/>
		)

		expect(await screen.findByText("Test Move")).toBeInTheDocument()
		expect(screen.getByText("L")).toBeInTheDocument()
		expect(
			screen.getByTestId("scored-remove-scored-move-1")
		).toBeInTheDocument()
	})

	it("shows toast when remove move is clicked", async () => {
		renderWithProviders(
			<ScoredMove
				scoredMove={mockScoredMove}
				scoredMovesList={mockScoredMovesList}
				scoredBonuses={mockScoredBonuses}
				availableMoves={mockAvailableMoves}
				availableBonuses={[]}
			/>
		)

		const removeButton = await screen.findByTestId(
			"scored-remove-scored-move-1"
		)
		fireEvent.click(removeButton)
		// error message appears
		await waitFor(() => {
			expect(toast.error).toHaveBeenCalledWith("Double Click to delete")
		})
		// item not removed
		expect(await screen.findByText("Test Move")).toBeInTheDocument()
		expect(screen.getByText("L")).toBeInTheDocument()
		expect(
			screen.getByTestId("scored-remove-scored-move-1")
		).toBeInTheDocument()
	})
	it("removes scored move when delete icon is double clicked", async () => {
		const { store } = renderWithProviders(
			<ScoredMove
				scoredMove={mockScoredMove}
				scoredMovesList={mockScoredMovesList}
				scoredBonuses={mockScoredBonuses}
				availableMoves={mockAvailableMoves}
				availableBonuses={[]}
			/>,
			{
				preloadedState: {
					score: {
						scoredMoves: [mockScoredMove],
						scoredBonuses: mockScoredBonuses,
						userRole: "Judge 1",
						selectedPaddler: 1,
						selectedRun: 1,
						currentMove: mockScoredMove.id
					}
				}
			}
		)

		const removeButton = await screen.findByTestId(
			"scored-remove-scored-move-1"
		)
		fireEvent.doubleClick(removeButton)
		// error message appears
		expect(toast.error).not.toHaveBeenCalled()
		// item not removed

		expect(store.getState().score.scoredMoves).toHaveLength(0)
		expect(store.getState().score.scoredBonuses).toHaveLength(0)
	})
	it("renders and scores an available bonus for the move", async () => {
		const mockBonusResponse: AvailableBonusType[] = [
			{
				id: "bonus-def-1",
				sheet_id: "test-id",
				move_id: "test-move-1",
				name: "Huge",
				score: 50
			}
		]

		const { store } = renderWithProviders(
			<ScoredMove
				scoredMove={mockScoredMove}
				scoredMovesList={mockScoredMovesList}
				scoredBonuses={[]}
				availableMoves={mockAvailableMoves}
				availableBonuses={mockBonusResponse}
			/>
		)

		expect(await screen.findByText("Test Move")).toBeInTheDocument()

		const bonusChip = await screen.findByTestId(
			"scored-remove-scored-move-1-bonus-def-1"
		)
		expect(bonusChip).toHaveTextContent("H")

		// BonusChip's own toggle behavior is covered by BonusChip.test.tsx;
		// this asserts ScoredMove correctly wires up the available bonus for
		// this move so a click reaches the store.
		fireEvent.click(bonusChip)

		await waitFor(() => {
			expect(store.getState().score.scoredBonuses).toEqual([
				expect.objectContaining({
					moveId: "scored-move-1",
					bonusId: "bonus-def-1"
				})
			])
		})
	})

	it("does not show remove button when actions are disabled", async () => {
		renderWithProviders(
			<ScoredMove
				scoredMove={mockScoredMove}
				scoredMovesList={mockScoredMovesList}
				scoredBonuses={mockScoredBonuses}
				availableMoves={mockAvailableMoves}
				availableBonuses={[]}
				chipActionsDisabled={true}
			/>
		)

		await screen.findByText("Test Move")
		expect(
			screen.queryByTestId("scored-remove-scored-move-1")
		).not.toBeInTheDocument()
	})

	it('shows "Unknown" when the move is not on the loaded scoresheet', async () => {
		renderWithProviders(
			<ScoredMove
				scoredMove={mockScoredMove}
				scoredMovesList={mockScoredMovesList}
				scoredBonuses={mockScoredBonuses}
				availableMoves={[]}
				availableBonuses={[]}
			/>
		)

		expect(await screen.findByText("Unknown")).toBeInTheDocument()
		expect(screen.queryByText("Test Move")).not.toBeInTheDocument()
	})

	describe("with the scoresheet's bonus relationships", () => {
		const bonusOnMove = (name: string, score = 10): AvailableBonusType => ({
			id: `bonus-${name}`,
			sheet_id: "sheet",
			move_id: "test-move-1",
			name,
			score
		})
		const scoredBonus = (name: string): scoredBonusType => ({
			id: `scored-${name}`,
			moveId: "scored-move-1",
			bonusId: `bonus-${name}`
		})
		const relationships: PydanticBonusRelationship[] = [
			{ kind: "includes", bonus_name: "Huge", related_bonus_name: "Air" },
			{
				kind: "excludes",
				bonus_name: "Clean",
				related_bonus_name: "SuperClean"
			}
		]

		const renderMove = async (
			availableBonuses: AvailableBonusType[],
			scoredBonuses: scoredBonusType[] = []
		) => {
			const view = renderWithProviders(
				<ScoredMove
					scoredMove={mockScoredMove}
					scoredMovesList={mockScoredMovesList}
					scoredBonuses={scoredBonuses}
					availableMoves={mockAvailableMoves}
					availableBonuses={availableBonuses}
					bonusRelationships={relationships}
				/>
			)
			await screen.findByText("Test Move")

			return view
		}
		const tapChip = (name: string) =>
			fireEvent.click(
				screen.getByTestId(`scored-remove-scored-move-1-bonus-${name}`)
			)
		const scoredBonusIds = (store: EnhancedStore<RootState>) =>
			store
				.getState()
				.score.scoredBonuses.map((b) => b.bonusId)
				.sort()

		it("tapping Huge also scores Air", async () => {
			const { store } = await renderMove([
				bonusOnMove("Air"),
				bonusOnMove("Huge")
			])

			tapChip("Huge")

			expect(scoredBonusIds(store)).toEqual(["bonus-Air", "bonus-Huge"])
		})

		it("tapping Huge on a move whose Air is worth 0 scores only Huge", async () => {
			const { store } = await renderMove([
				bonusOnMove("Air", 0),
				bonusOnMove("Huge")
			])

			tapChip("Huge")

			expect(scoredBonusIds(store)).toEqual(["bonus-Huge"])
		})

		it("tapping Clean replaces SuperClean", async () => {
			const { store } = await renderMove(
				[bonusOnMove("Clean"), bonusOnMove("SuperClean")],
				[scoredBonus("SuperClean")]
			)

			tapChip("Clean")

			expect(scoredBonusIds(store)).toEqual(["bonus-Clean"])
		})

		it("removing Huge keeps Air", async () => {
			const { store } = await renderMove(
				[bonusOnMove("Air"), bonusOnMove("Huge")],
				[scoredBonus("Air"), scoredBonus("Huge")]
			)

			tapChip("Huge")

			expect(scoredBonusIds(store)).toEqual(["bonus-Air"])
		})
	})
})
