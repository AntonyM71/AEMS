import { configureStore } from "@reduxjs/toolkit"
import { act, fireEvent, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import React from "react"
import { server } from "../../../../mocks/server"
import { scoringReducer, updatePaddler } from "../../../../redux/atoms/scoring"
import { aemsApi } from "../../../../redux/services/aemsApi"
import { AvailableMoveDirections } from "../Interfaces"
import { MoveCard } from "../MoveCard"
import { renderWithProviders } from "../../../../testUtils"

// Need to ensure MSW intercepts requests
beforeAll(() => server.listen())
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

const testMoves = [
	{
		id: "1",
		name: "Single Test",
		direction: "S" as AvailableMoveDirections,
		fl_score: 10,
		rb_score: 10
	},
	{
		id: "2",
		name: "LR Test",
		direction: "LR" as AvailableMoveDirections,
		fl_score: 15,
		rb_score: 15
	},
	{
		id: "3",
		name: "FB Test",
		direction: "FB" as AvailableMoveDirections,
		fl_score: 20,
		rb_score: 20
	}
]

const createTestStore = () => {
	const store = configureStore({
		reducer: {
			score: scoringReducer,
			[aemsApi.reducerPath]: aemsApi.reducer
		},
		middleware: (getDefaultMiddleware) =>
			getDefaultMiddleware().concat(aemsApi.middleware),
		preloadedState: {
			score: {
				selectedPaddler: 0,
				selectedRun: 0,
				scoredMoves: [],
				scoredBonuses: [],
				mysteryMultiplier: 1,
				currentMove: "",
				userRole: ""
			}
		}
	})

	return store
}

describe("MoveCard", () => {
	let user: ReturnType<typeof userEvent.setup>

	beforeEach(() => {
		jest.clearAllMocks()
		user = userEvent.setup()
	})

	afterEach(() => {
		jest.resetModules()
	})

	it("renders single direction move correctly", () => {
		const store = createTestStore()
		const singleMove = testMoves[0] // Using the Single Test move

		renderWithProviders(
			<MoveCard move={singleMove} isRunLocked={false} />,
			{ store }
		)

		expect(screen.getByText("Single Test")).toBeInTheDocument()
		expect(screen.getByText("Single")).toBeInTheDocument()
		expect(screen.getByRole("button")).toBeEnabled()
	})

	it("renders left/right direction move correctly", async () => {
		const store = createTestStore()
		const lrMove = testMoves[1] // Using the LR Test move

		renderWithProviders(<MoveCard move={lrMove} isRunLocked={false} />, {
			store
		})

		expect(screen.getByText("LR Test")).toBeInTheDocument()
		const leftButton = screen.getByText("L")
		const rightButton = screen.getByText("R")

		expect(leftButton).toBeEnabled()
		expect(rightButton).toBeEnabled()

		// Test button clicks and wait for state updates
		await user.click(leftButton)

		// Use async assertions to wait for state updates
		await expect(() => {
			const state = store.getState()
			expect(state.score.scoredMoves).toHaveLength(1)
			expect(state.score.scoredMoves[0].direction).toBe("L")
			expect(state.score.scoredMoves[0].moveId).toBe(lrMove.id)
		}).not.toThrow()
	})

	it("renders front/back direction move correctly", async () => {
		const store = createTestStore()
		const fbMove = testMoves[2] // Using the FB Test move

		renderWithProviders(<MoveCard move={fbMove} isRunLocked={false} />, {
			store
		})

		expect(screen.getByText("FB Test")).toBeInTheDocument()
		const frontButton = screen.getByText("F")
		const backButton = screen.getByText("B")

		expect(frontButton).toBeEnabled()
		expect(backButton).toBeEnabled()

		// Test front button click and wait for state updates
		await user.click(frontButton)

		await expect(() => {
			const state = store.getState()
			expect(state.score.scoredMoves).toHaveLength(1)
			expect(state.score.scoredMoves[0].direction).toBe("F")
			expect(state.score.scoredMoves[0].moveId).toBe(fbMove.id)
		}).not.toThrow()

		// Test back button click and wait for state updates
		await user.click(backButton)

		await expect(() => {
			const state = store.getState()
			expect(state.score.scoredMoves).toHaveLength(2)
			expect(state.score.scoredMoves[1].direction).toBe("B")
			expect(state.score.scoredMoves[1].moveId).toBe(fbMove.id)
		}).not.toThrow()
	})

	it("disables buttons when isRunLocked is true", () => {
		const store = createTestStore()

		// Test with all move types
		const moves = [
			testMoves[0], // Single
			testMoves[1], // LR
			testMoves[2] // FB
		]

		const { unmount } = renderWithProviders(
			<MoveCard move={moves[0]} isRunLocked={true} />,
			{ store }
		)

		// Get all buttons and verify they're disabled
		let buttons = screen.getAllByRole("button")
		buttons.forEach((button) => {
			expect(button).toBeDisabled()
		})
		unmount()

		// Test LR move
		const { unmount: unmountLR } = renderWithProviders(
			<MoveCard move={moves[1]} isRunLocked={true} />,
			{ store }
		)
		buttons = screen.getAllByRole("button")
		buttons.forEach((button) => {
			expect(button).toBeDisabled()
		})
		unmountLR()

		// Test FB move
		renderWithProviders(<MoveCard move={moves[2]} isRunLocked={true} />, {
			store
		})
		buttons = screen.getAllByRole("button")
		buttons.forEach((button) => {
			expect(button).toBeDisabled()
		})

		// Verify no moves were added to the store
		const state = store.getState()
		expect(state.score.scoredMoves).toHaveLength(0)
	})
})

describe("MoveCard for a timed move", () => {
	const mush = {
		id: "mush",
		name: "Mystery/Mush",
		direction: "T" as AvailableMoveDirections,
		fl_score: 20,
		rb_score: 0
	}

	beforeEach(() => jest.useFakeTimers())
	afterEach(() => jest.useRealTimers())

	const heldFor = (
		ms: number,
		release: "pointerUp" | "pointerCancel" | "lostPointerCapture"
	) => {
		const button = screen.getByTestId("hold-mush")
		fireEvent.pointerDown(button)
		act(() => {
			jest.advanceTimersByTime(ms)
		})
		fireEvent[release](button)
	}

	it("adds an instance carrying the whole seconds held, rounded down", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})

		heldFor(3800, "pointerUp")

		expect(store.getState().score.scoredMoves).toEqual([
			expect.objectContaining({
				moveId: "mush",
				direction: "T",
				seconds: 3
			})
		])
	})

	it("counts the seconds up while the button is held", () => {
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store: createTestStore()
		})

		fireEvent.pointerDown(screen.getByTestId("hold-mush"))
		act(() => {
			jest.advanceTimersByTime(2500)
		})

		expect(screen.getByTestId("held-mush")).toHaveTextContent("2.5")
	})

	it("records nothing when the pointer is cancelled", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})

		heldFor(2200, "pointerCancel")

		expect(store.getState().score.scoredMoves).toEqual([])
		expect(screen.getByTestId("held-mush")).toHaveTextContent("0.0")
	})

	it("records nothing when the pointer capture is lost", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})

		heldFor(2200, "lostPointerCapture")

		expect(store.getState().score.scoredMoves).toEqual([])
	})

	it("records nothing when focus leaves a keyboard hold", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})
		const button = screen.getByTestId("hold-mush")

		fireEvent.keyDown(button, { key: " " })
		act(() => {
			jest.advanceTimersByTime(2200)
		})
		fireEvent.blur(button)
		fireEvent.keyUp(button, { key: " " })

		expect(store.getState().score.scoredMoves).toEqual([])
	})

	it("records one instance for a normal release, where pointerup is followed by lostpointercapture", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})
		const button = screen.getByTestId("hold-mush")

		fireEvent.pointerDown(button)
		act(() => {
			jest.advanceTimersByTime(2200)
		})
		fireEvent.pointerUp(button)
		fireEvent.lostPointerCapture(button)

		expect(
			store.getState().score.scoredMoves.map((m) => m.seconds)
		).toEqual([2])
	})

	it("records a 2 second instance for Space held and released", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})
		const button = screen.getByTestId("hold-mush")

		fireEvent.keyDown(button, { key: " " })
		act(() => {
			jest.advanceTimersByTime(1000)
		})
		fireEvent.keyDown(button, { key: " ", repeat: true })
		act(() => {
			jest.advanceTimersByTime(1000)
		})
		fireEvent.keyUp(button, { key: " " })

		expect(
			store.getState().score.scoredMoves.map((m) => m.seconds)
		).toEqual([2])
	})

	it("adds an instance of 0 seconds for a 0.6 second hold", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})

		heldFor(600, "pointerUp")

		expect(
			store.getState().score.scoredMoves.map((m) => m.seconds)
		).toEqual([0])
	})

	it("records 60 seconds for a 75 second hold", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})

		heldFor(75000, "pointerUp")

		expect(
			store.getState().score.scoredMoves.map((m) => m.seconds)
		).toEqual([60])
	})

	describe("when the run is locked or the selection changes mid-hold", () => {
		const LockableCard = () => {
			const [locked, setLocked] = React.useState(false)

			return (
				<>
					<button onClick={() => setLocked((l) => !l)}>
						toggle lock
					</button>
					<MoveCard move={mush} isRunLocked={locked} />
				</>
			)
		}

		it("adds nothing when the run locks mid-hold, and a later hold counts from its own press", () => {
			const store = createTestStore()
			renderWithProviders(<LockableCard />, { store })
			const toggle = screen.getByText("toggle lock")

			fireEvent.pointerDown(screen.getByTestId("hold-mush"))
			act(() => {
				jest.advanceTimersByTime(5000)
			})
			fireEvent.click(toggle)
			fireEvent.click(toggle)
			expect(store.getState().score.scoredMoves).toEqual([])

			fireEvent.pointerDown(screen.getByTestId("hold-mush"))
			act(() => {
				jest.advanceTimersByTime(1500)
			})
			fireEvent.pointerUp(screen.getByTestId("hold-mush"))

			expect(
				store.getState().score.scoredMoves.map((m) => m.seconds)
			).toEqual([1])
		})

		it("adds nothing to the new paddler's run when the paddler changes mid-hold", () => {
			const store = createTestStore()
			renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
				store
			})

			fireEvent.pointerDown(screen.getByTestId("hold-mush"))
			act(() => {
				jest.advanceTimersByTime(3000)
			})
			act(() => {
				store.dispatch(updatePaddler(1))
			})
			fireEvent.pointerUp(screen.getByTestId("hold-mush"))

			expect(store.getState().score.scoredMoves).toEqual([])
		})
	})

	it("adds a separate instance for each hold", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})

		heldFor(4000, "pointerUp")
		heldFor(1000, "pointerUp")

		expect(
			store.getState().score.scoredMoves.map((m) => m.seconds)
		).toEqual([4, 1])
	})

	it("adds nothing when the button was never pressed", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked={false} />, {
			store
		})

		fireEvent.pointerUp(screen.getByTestId("hold-mush"))

		expect(store.getState().score.scoredMoves).toEqual([])
	})

	it("cannot be pressed on a locked run", () => {
		const store = createTestStore()
		renderWithProviders(<MoveCard move={mush} isRunLocked />, { store })

		expect(screen.getByTestId("hold-mush")).toBeDisabled()
	})
})
