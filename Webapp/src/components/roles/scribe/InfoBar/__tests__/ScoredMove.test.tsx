import { fireEvent, screen, waitFor } from "@testing-library/react"
import toast from "react-hot-toast"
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

	describe("Huge selects Air", () => {
		const bonuses = (airScore: number): AvailableBonusType[] => [
			{
				id: "air-id",
				sheet_id: "s",
				move_id: "test-move-1",
				name: "Air",
				score: airScore
			},
			{
				id: "huge-id",
				sheet_id: "s",
				move_id: "test-move-1",
				name: "Huge",
				score: 50
			}
		]
		const renderMove = (airScore: number) =>
			renderWithProviders(
				<ScoredMove
					scoredMove={mockScoredMove}
					scoredMovesList={mockScoredMovesList}
					scoredBonuses={[]}
					availableMoves={mockAvailableMoves}
					availableBonuses={bonuses(airScore)}
				/>
			)
		const tapHuge = async () =>
			fireEvent.click(
				await screen.findByTestId("scored-remove-scored-move-1-huge-id")
			)

		it("scores Air along with Huge", async () => {
			const { store } = renderMove(30)
			await tapHuge()
			await waitFor(() =>
				expect(
					store
						.getState()
						.score.scoredBonuses.map((b) => b.bonusId)
						.sort()
				).toEqual(["air-id", "huge-id"])
			)
		})

		it("does not score Air for a move whose Air is worth 0 (Space Godzilla)", async () => {
			const { store } = renderMove(0)
			await tapHuge()
			await waitFor(() =>
				expect(
					store.getState().score.scoredBonuses.map((b) => b.bonusId)
				).toEqual(["huge-id"])
			)
		})

		it("keeps Air when Huge is removed", async () => {
			const scoredBoth: scoredBonusType[] = [
				{ id: "sb-air", moveId: "scored-move-1", bonusId: "air-id" },
				{ id: "sb-huge", moveId: "scored-move-1", bonusId: "huge-id" }
			]
			const { store } = renderWithProviders(
				<ScoredMove
					scoredMove={mockScoredMove}
					scoredMovesList={mockScoredMovesList}
					scoredBonuses={scoredBoth}
					availableMoves={mockAvailableMoves}
					availableBonuses={bonuses(30)}
				/>
			)
			await tapHuge()
			await waitFor(() =>
				expect(
					store.getState().score.scoredBonuses.map((b) => b.bonusId)
				).toEqual(["air-id"])
			)
		})
	})
})
