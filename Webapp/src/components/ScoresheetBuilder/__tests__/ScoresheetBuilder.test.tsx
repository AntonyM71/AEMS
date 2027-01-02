import { configureStore } from "@reduxjs/toolkit"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse, delay } from "msw"
import { Toaster, toast } from "react-hot-toast"
import { server } from "../../../mocks/server"
import { competitionsReducer } from "../../../redux/atoms/competitions"
import { aemsApi } from "../../../redux/services/aemsApi"
import { ScoresheetMoves } from "../ScoresheetBuilder"
import { renderWithProviders } from "../../../testUtils"

interface AvailableMoves {
	id: string
	sheet_id: string
	name: string
	fl_score: number
	rb_score: number
	direction: "LR" | "FB" | "S"
	display_order?: number
}

interface AvailableBonuses {
	id: string
	sheet_id: string
	move_id: string
	name: string
	score: number
	display_order?: number
}

const mockMoves: AvailableMoves[] = [
	{
		id: "1",
		sheet_id: "test-id",
		name: "Test Move",
		fl_score: 10,
		rb_score: 20,
		direction: "LR"
	}
]

const mockBonuses: AvailableBonuses[] = [
	{
		id: "1",
		sheet_id: "test-id",
		move_id: "1",
		name: "Test Bonus",
		score: 5
	}
]

// Create a test store
const createTestStore = () =>
	configureStore({
		reducer: {
			[aemsApi.reducerPath]: aemsApi.reducer,
			competitions: competitionsReducer
		},
		middleware: (getDefaultMiddleware) =>
			getDefaultMiddleware().concat(aemsApi.middleware)
	})

const renderScoresheet = (store: ReturnType<typeof createTestStore>) =>
	renderWithProviders(
		<>
			<Toaster />
			<ScoresheetMoves selectedScoresheet="test-id" />
		</>,
		{ store }
	)

const waitForScoresheetToLoad = async (timeout?: number) => {
	await waitFor(
		() => {
			expect(
				screen.queryByTestId("loading-skeleton")
			).not.toBeInTheDocument()
		},
		timeout ? { timeout } : undefined
	)
}

const buildMove = (
	id: string,
	name: string,
	fl_score: number,
	rb_score: number,
	direction: AvailableMoves["direction"]
): AvailableMoves => ({
	id,
	sheet_id: "test-id",
	name,
	fl_score,
	rb_score,
	direction
})

const createTwoMoves = (): AvailableMoves[] => [
	buildMove("1", "First Move", 10, 20, "LR"),
	buildMove("2", "Second Move", 30, 40, "FB")
]

const createThreeMoves = (): AvailableMoves[] => [
	...createTwoMoves(),
	buildMove("3", "Third Move", 50, 60, "FB")
]

const getOrderedMoveNames = () =>
	screen
		.getAllByRole("textbox", {
			name: "Name"
		})
		.map((input) => (input instanceof HTMLInputElement ? input.value : ""))
		.filter((value) => Boolean(value))

const useScoresheetHandlers = ({
	moves = mockMoves,
	bonuses = mockBonuses,
	onSubmit
}: {
	moves?: AvailableMoves[]
	bonuses?: AvailableBonuses[]
	onSubmit?: (body: Record<string, any>) => void | Promise<void>
} = {}) => {
	const handlers = [
		http.get("/api/availablemoves", () => HttpResponse.json(moves)),
		http.get("/api/availablebonuses", () => HttpResponse.json(bonuses))
	]

	if (onSubmit) {
		handlers.push(
			http.post("/api/addUpdateScoresheet/:id", async ({ request }) => {
				await onSubmit((await request.json()) as Record<string, any>)

				return HttpResponse.json({ success: true })
			})
		)
	}

	server.use(...handlers)
}

describe("ScoresheetMoves", () => {
	let store: ReturnType<typeof createTestStore>

	beforeEach(() => {
		store = createTestStore()
		jest.clearAllMocks()
	})

	afterEach(() => {
		jest.resetAllMocks()
	})

	it("shows loading state when data is being fetched", async () => {
		// Use MSW to delay the responses
		server.use(
			http.get("/api/availablemoves", async () => {
				await delay(100)

				return HttpResponse.json([])
			}),
			http.get("/api/availablebonuses", async () => {
				await delay(100)

				return HttpResponse.json([])
			})
		)

		renderScoresheet(store)

		expect(screen.getByTestId("loading-skeleton")).toBeInTheDocument()

		// Wait for loading state to disappear
		await waitFor(() => !screen.queryByTestId("loading-skeleton"))
	})

	it("shows empty state with just header and add move when no moves exist", async () => {
		// Use MSW to return empty arrays
		server.use(
			http.get("/api/availablemoves", async () => {
				await delay(10)

				return HttpResponse.json([])
			}),
			http.get("/api/availablebonuses", async () => {
				await delay(10)

				return HttpResponse.json([])
			})
		)

		renderScoresheet(store)

		await waitForScoresheetToLoad(1000)

		// Should show header with column names
		const headers = screen.getAllByText(
			(content, element) =>
				// Only match Typography elements to avoid matching input labels
				element?.tagName.toLowerCase() === "p" &&
				["Name", "Direction", "F/R Score", "L/B Score"].includes(
					content
				)
		)
		expect(headers).toHaveLength(4)

		// Should show add move button but no edit/delete move components
		expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument()
		expect(screen.queryByTestId("edit-delete-move")).not.toBeInTheDocument()

		// Should show update scoresheet button
		expect(
			screen.getByRole("button", { name: "Update Scoresheet" })
		).toBeInTheDocument()
	})

	it("displays existing moves and bonuses", async () => {
		server.use(
			http.get("/api/availablemoves", async () => {
				await delay(10)

				return HttpResponse.json(mockMoves)
			}),
			http.get("/api/availablebonuses", async () => {
				await delay(10)

				return HttpResponse.json(mockBonuses)
			})
		)

		renderScoresheet(store)

		await waitForScoresheetToLoad(1000)

		// Check move data is displayed
		const moveNameInput = await screen.findByDisplayValue("Test Move")
		expect(moveNameInput).toBeInTheDocument()

		// Check score inputs
		const moveFlInput = screen.getByDisplayValue("10")
		expect(moveFlInput).toBeInTheDocument()

		// Check direction select
		const directionSelect = screen.getAllByRole("combobox")[0]
		expect(directionSelect).toHaveTextContent("L/R")

		// Verify we can change direction
		const user = userEvent.setup()
		await user.click(directionSelect)
		const fbOption = screen.getByRole("option", { name: "F/B" })
		await user.click(fbOption)
		expect(directionSelect).toHaveTextContent("F/B")

		// Check bonus data is displayed
		const bonusHeaders = screen.getByText(
			(content, element) =>
				element?.tagName.toLowerCase() === "p" &&
				content === "Test Bonus"
		)
		expect(bonusHeaders).toBeInTheDocument()

		const bonusScoreInput = screen.getByDisplayValue("5")
		expect(bonusScoreInput).toBeInTheDocument()
	})

	describe("the mystery multiplier flag", () => {
		const serveSheet = (uses_mystery_multiplier: boolean) =>
			server.use(
				http.get("/api/availablemoves", () =>
					HttpResponse.json(mockMoves)
				),
				http.get("/api/availablebonuses", () =>
					HttpResponse.json(mockBonuses)
				),
				http.get("/api/scoresheet", () =>
					HttpResponse.json([
						{
							id: "test-id",
							name: "Sheet",
							uses_mystery_multiplier
						}
					])
				)
			)

		it("shows the saved setting", async () => {
			serveSheet(true)
			renderScoresheet(store)
			await waitForScoresheetToLoad()

			await waitFor(() =>
				expect(
					screen.getByTestId("uses-mystery-multiplier")
				).toBeChecked()
			)
		})

		it("is off for a scoresheet that never set it", async () => {
			serveSheet(false)
			renderScoresheet(store)
			await waitForScoresheetToLoad()

			expect(
				screen.getByTestId("uses-mystery-multiplier")
			).not.toBeChecked()
		})

		it("warns of an unsaved change when toggled, and sends the setting on save", async () => {
			serveSheet(false)
			let saved: Record<string, any> | undefined
			server.use(
				http.post(
					"/api/addUpdateScoresheet/:id",
					async ({ request }) => {
						saved = (await request.json()) as Record<string, any>

						return HttpResponse.json({ success: true })
					}
				)
			)
			const user = userEvent.setup()
			renderScoresheet(store)
			await waitForScoresheetToLoad()

			await user.click(screen.getByTestId("uses-mystery-multiplier"))

			expect(
				await screen.findByText(/You have unsaved changes/)
			).toBeInTheDocument()
			await user.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)

			await waitFor(() =>
				expect(saved?.uses_mystery_multiplier).toBe(true)
			)
		})
	})

	describe("saving before the mystery multiplier setting has loaded", () => {
		const captureSave = () => {
			const saved: { body?: Record<string, any> } = {}
			server.use(
				http.get("/api/availablemoves", () =>
					HttpResponse.json(mockMoves)
				),
				http.get("/api/availablebonuses", () =>
					HttpResponse.json(mockBonuses)
				),
				http.post(
					"/api/addUpdateScoresheet/:id",
					async ({ request }) => {
						saved.body = (await request.json()) as Record<
							string,
							any
						>

						return HttpResponse.json({ success: true })
					}
				)
			)

			return saved
		}

		it("omits the setting and disables the checkbox while the scoresheet is loading", async () => {
			const saved = captureSave()
			server.use(
				http.get("/api/scoresheet", async () => {
					await delay(1500)

					return HttpResponse.json([
						{
							id: "test-id",
							name: "Sheet",
							uses_mystery_multiplier: true
						}
					])
				})
			)
			const user = userEvent.setup()
			renderScoresheet(store)
			await waitForScoresheetToLoad()

			expect(screen.getByTestId("uses-mystery-multiplier")).toBeDisabled()
			await user.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)

			await waitFor(() => expect(saved.body).toBeDefined())
			expect(saved.body).not.toHaveProperty("uses_mystery_multiplier")
		})

		it("omits the setting when the scoresheet query fails", async () => {
			const saved = captureSave()
			server.use(
				http.get("/api/scoresheet", () =>
					HttpResponse.json({ detail: "boom" }, { status: 500 })
				)
			)
			const user = userEvent.setup()
			renderScoresheet(store)
			await waitForScoresheetToLoad()

			await waitFor(() =>
				expect(
					screen.getByTestId("uses-mystery-multiplier")
				).toBeDisabled()
			)
			await user.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)

			await waitFor(() => expect(saved.body).toBeDefined())
			expect(saved.body).not.toHaveProperty("uses_mystery_multiplier")
		})
	})

	it("successfully updates scoresheet", async () => {
		let updateCalled = false

		server.use(
			http.get("/api/availablemoves", () => HttpResponse.json(mockMoves)),
			http.get("/api/availablebonuses", () =>
				HttpResponse.json(mockBonuses)
			),
			http.post("/api/addUpdateScoresheet/:id", async ({ request }) => {
				updateCalled = true

				const body = (await request.json()) as Record<string, any>
				expect(body.moves).toEqual([
					{
						...mockMoves[0],
						display_order: 0
					}
				])
				expect(body.bonuses).toEqual([
					{
						...mockBonuses[0],
						display_order: 0
					}
				])

				return HttpResponse.json({ success: true })
			})
		)

		renderScoresheet(store)

		// Wait for loading to finish and update button to appear
		const updateButton = await screen.findByRole("button", {
			name: "Update Scoresheet"
		})
		fireEvent.click(updateButton)

		// Verify update was called
		await waitFor(() => {
			expect(updateCalled).toBe(true)
		})

		// Check success toast was shown
		await waitFor(() => {
			expect(toast.success).toHaveBeenCalled()
		})
	})

	it("shows an error toast, and no success toast, when the update fails", async () => {
		server.use(
			http.get("/api/availablemoves", () => HttpResponse.json(mockMoves)),
			http.get("/api/availablebonuses", () =>
				HttpResponse.json(mockBonuses)
			),
			http.post("/api/addUpdateScoresheet/:id", () =>
				HttpResponse.json({ detail: "boom" }, { status: 500 })
			)
		)

		renderScoresheet(store)

		const updateButton = await screen.findByRole("button", {
			name: "Update Scoresheet"
		})
		fireEvent.click(updateButton)

		await waitFor(() => {
			expect(toast.error).toHaveBeenCalledWith(
				"Failed to update scoresheet"
			)
		})
		expect(toast.success).not.toHaveBeenCalled()
	})

	it("updates move display order when a move is reordered", async () => {
		useScoresheetHandlers({ moves: createTwoMoves(), bonuses: [] })

		renderScoresheet(store)
		await waitForScoresheetToLoad()

		const moveDownButtons = screen.getAllByTestId("move-down-button")
		fireEvent.click(moveDownButtons[0])

		expect(getOrderedMoveNames().slice(0, 2)).toEqual([
			"Second Move",
			"First Move"
		])

		expect(screen.getByTestId("move-row-1")).toHaveAttribute(
			"data-highlighted",
			"true"
		)
		expect(screen.getByTestId("move-row-2")).toHaveAttribute(
			"data-highlighted",
			"true"
		)

		await waitFor(
			() => {
				expect(screen.getByTestId("move-row-1")).toHaveAttribute(
					"data-highlighted",
					"false"
				)
			},
			{ timeout: 2000 }
		)
		expect(screen.getByTestId("move-row-2")).toHaveAttribute(
			"data-highlighted",
			"false"
		)
	})

	it("moves a move up and highlights both swapped rows", async () => {
		useScoresheetHandlers({ moves: createTwoMoves(), bonuses: [] })

		renderScoresheet(store)
		await waitForScoresheetToLoad()

		// The first move can't move up, and the last can't move down
		expect(screen.getAllByTestId("move-up-button")[0]).toBeDisabled()
		expect(screen.getAllByTestId("move-down-button")[1]).toBeDisabled()

		const moveUpButtons = screen.getAllByTestId("move-up-button")
		fireEvent.click(moveUpButtons[1])

		expect(getOrderedMoveNames().slice(0, 2)).toEqual([
			"Second Move",
			"First Move"
		])
		expect(screen.getByTestId("move-row-1")).toHaveAttribute(
			"data-highlighted",
			"true"
		)
		expect(screen.getByTestId("move-row-2")).toHaveAttribute(
			"data-highlighted",
			"true"
		)
	})

	it("does not let a stale highlight timer wipe out a second reorder's highlight early", async () => {
		useScoresheetHandlers({ moves: createThreeMoves(), bonuses: [] })

		renderScoresheet(store)
		await waitForScoresheetToLoad()

		// Fake timers only from here: the data-loading wait above needs real
		// timers to work with MSW, but the highlight window itself needs
		// exact, deterministic timing rather than a wall-clock race.
		jest.useFakeTimers()
		try {
			// Swap moves 1 and 2 down (highlights 1 & 2, clearing at t+500ms).
			fireEvent.click(screen.getAllByTestId("move-down-button")[0])

			// Shortly after, swap the (now second) move down again, against
			// move 3, before the first swap's highlight has cleared. This
			// should both replace the highlighted set (1 & 2 -> 1 & 3) and
			// cancel the first swap's pending clear timer, rather than
			// leaving that timer to fire later and wipe out the second
			// swap's highlight early.
			act(() => {
				jest.advanceTimersByTime(100)
			})
			fireEvent.click(screen.getAllByTestId("move-down-button")[1])

			expect(screen.getByTestId("move-row-1")).toHaveAttribute(
				"data-highlighted",
				"true"
			)
			expect(screen.getByTestId("move-row-2")).toHaveAttribute(
				"data-highlighted",
				"false"
			)
			expect(screen.getByTestId("move-row-3")).toHaveAttribute(
				"data-highlighted",
				"true"
			)

			// Advance past the point where the first swap's (uncancelled)
			// timer would have fired - t+500ms after the first click, i.e.
			// 400ms from here - but before the second swap's own timer,
			// which fires 500ms after the second click.
			act(() => {
				jest.advanceTimersByTime(420)
			})

			expect(screen.getByTestId("move-row-1")).toHaveAttribute(
				"data-highlighted",
				"true"
			)
			expect(screen.getByTestId("move-row-3")).toHaveAttribute(
				"data-highlighted",
				"true"
			)

			// Advance past the second swap's own timer
			act(() => {
				jest.advanceTimersByTime(100)
			})

			expect(screen.getByTestId("move-row-1")).toHaveAttribute(
				"data-highlighted",
				"false"
			)
			expect(screen.getByTestId("move-row-3")).toHaveAttribute(
				"data-highlighted",
				"false"
			)
		} finally {
			jest.useRealTimers()
		}
	})

	it("removes a move from the scoresheet on double click, but not on a single click", async () => {
		useScoresheetHandlers({ moves: createTwoMoves(), bonuses: [] })

		renderScoresheet(store)
		await waitForScoresheetToLoad()

		expect(
			await screen.findByDisplayValue("First Move")
		).toBeInTheDocument()
		expect(screen.getByDisplayValue("Second Move")).toBeInTheDocument()

		const deleteButtons = screen.getAllByTestId("delete-button")
		fireEvent.click(deleteButtons[0])

		await waitFor(() => {
			expect(toast.error).toHaveBeenCalledWith("Double Click to delete")
		})
		// A mis-click alone must not remove the move
		expect(screen.getByDisplayValue("First Move")).toBeInTheDocument()

		fireEvent.doubleClick(deleteButtons[0])

		await waitFor(() => {
			expect(
				screen.queryByDisplayValue("First Move")
			).not.toBeInTheDocument()
		})
		expect(screen.getByDisplayValue("Second Move")).toBeInTheDocument()
	})

	it("deletes a bonus type from all moves", async () => {
		useScoresheetHandlers()

		renderScoresheet(store)
		await waitForScoresheetToLoad()

		// Wait for Test Bonus to appear
		const testBonusText = await screen.findByText(
			(content, element) =>
				element?.tagName.toLowerCase() === "p" &&
				content === "Test Bonus"
		)
		expect(testBonusText).toBeInTheDocument()

		// Find and click the delete button next to Test Bonus
		const deleteButton = screen.getByTestId("delete-bonus-Test Bonus")
		expect(deleteButton).toBeInTheDocument()

		const user = userEvent.setup()
		await user.click(deleteButton)

		// Verify the bonus is removed from the header
		expect(screen.queryByText("Test Bonus")).not.toBeInTheDocument()

		// Verify the bonus input field is removed
		expect(screen.queryByDisplayValue("5")).not.toBeInTheDocument()
	})

	it("adds a new bonus type to all moves", async () => {
		useScoresheetHandlers()

		renderScoresheet(store)
		await waitForScoresheetToLoad()

		// Add a new bonus type
		const bonusInput = screen.getByLabelText("Add New Bonus")
		const user = userEvent.setup()
		await user.type(bonusInput, "New Bonus{enter}")

		// Verify the new bonus appears in the header
		const newBonusText = screen.getByText(
			(content, element) =>
				element?.tagName.toLowerCase() === "p" &&
				content === "New Bonus"
		)
		expect(newBonusText).toBeInTheDocument()

		// Verify a new bonus input field appears for the existing move with default score of 0
		const newBonusInputs = screen.getAllByDisplayValue("0")
		// The last input should be our new bonus input
		const newBonusInput = newBonusInputs[newBonusInputs.length - 1]
		expect(newBonusInput).toBeInTheDocument()

		// Verify error toast is shown if we try to add the same bonus again
		await user.type(bonusInput, "New Bonus{enter}")
		await waitFor(() => {
			expect(toast.error).toHaveBeenCalledWith("Bonus already exists")
		})
	})

	it("adds a new move to the scoresheet, keeping existing moves in place", async () => {
		useScoresheetHandlers()

		renderScoresheet(store)
		await waitForScoresheetToLoad()

		// Before adding, only the existing move and the "add move" row itself
		// have a "Test Bonus" score field
		expect(screen.getAllByTestId("test bonus-field")).toHaveLength(2)

		// The "add move" row is the last "Name" field on the page
		const user = userEvent.setup()
		const nameInputsBefore = screen.getAllByLabelText("Name")
		expect(nameInputsBefore).toHaveLength(2)
		await user.type(nameInputsBefore[1], "New Move")

		await user.click(screen.getByRole("button", { name: "Add" }))

		// The existing move is untouched, and the new move now has its own row
		expect(screen.getByDisplayValue("Test Move")).toBeInTheDocument()
		expect(await screen.findByDisplayValue("New Move")).toBeInTheDocument()

		// The add-move row resets back to empty, ready for the next move
		const nameInputsAfter = screen.getAllByLabelText("Name")
		expect(nameInputsAfter).toHaveLength(3)
		expect(nameInputsAfter[2]).toHaveValue("")

		// The new move got its own "Test Bonus" score field, on top of the
		// existing move's and the reset add-move row's
		expect(screen.getAllByTestId("test bonus-field")).toHaveLength(3)
	})

	it("removes a deleted move's bonuses from the submitted scoresheet", async () => {
		const twoMoves = createTwoMoves()
		const bonusesForBothMoves: AvailableBonuses[] = [
			{
				id: "bonus-1",
				sheet_id: "test-id",
				move_id: "1",
				name: "Air",
				score: 5
			},
			{
				id: "bonus-2",
				sheet_id: "test-id",
				move_id: "2",
				name: "Air",
				score: 7
			}
		]

		let submittedBonuses: AvailableBonuses[] = []

		useScoresheetHandlers({
			moves: twoMoves,
			bonuses: bonusesForBothMoves,
			onSubmit: (body) => {
				submittedBonuses = body.bonuses as AvailableBonuses[]
			}
		})

		renderScoresheet(store)
		await waitForScoresheetToLoad()

		expect(
			await screen.findByDisplayValue("First Move")
		).toBeInTheDocument()

		// Double click deletes; a single click alone must not
		const deleteButtons = screen.getAllByTestId("delete-button")
		fireEvent.doubleClick(deleteButtons[0])

		await waitFor(() => {
			expect(
				screen.queryByDisplayValue("First Move")
			).not.toBeInTheDocument()
		})
		expect(screen.getByDisplayValue("Second Move")).toBeInTheDocument()

		fireEvent.click(
			screen.getByRole("button", { name: "Update Scoresheet" })
		)

		await waitFor(() => {
			expect(toast.success).toHaveBeenCalled()
		})

		// Only the remaining move's bonus should be submitted - the deleted
		// move's bonus must not linger in the payload
		expect(submittedBonuses).toHaveLength(1)
		expect(submittedBonuses[0].move_id).toBe("2")
	})

	describe("unsaved changes warning", () => {
		const unsavedWarning = () => screen.queryByText(/unsaved changes/i)

		const loadScoresheet = async () => {
			renderScoresheet(store)
			await screen.findByDisplayValue("Test Move")
		}

		const renameMove = async (name: string) => {
			const nameInput = screen.getByDisplayValue("Test Move")
			const user = userEvent.setup()
			await user.clear(nameInput)
			await user.type(nameInput, name)
		}

		it("is not shown for a freshly loaded scoresheet", async () => {
			useScoresheetHandlers()
			await loadScoresheet()

			expect(unsavedWarning()).not.toBeInTheDocument()
		})

		it("is shown after a move is edited and cleared when the edit is undone", async () => {
			useScoresheetHandlers()
			await loadScoresheet()

			fireEvent.change(screen.getByDisplayValue("Test Move"), {
				target: { value: "Renamed Move" }
			})
			expect(unsavedWarning()).toBeInTheDocument()

			fireEvent.change(screen.getByDisplayValue("Renamed Move"), {
				target: { value: "Test Move" }
			})
			expect(unsavedWarning()).not.toBeInTheDocument()
		})

		it("is cleared when a bonus score is typed back to its saved value", async () => {
			useScoresheetHandlers()
			await loadScoresheet()
			const bonusInput = screen.getByDisplayValue("5")

			fireEvent.change(bonusInput, { target: { value: "7" } })
			expect(unsavedWarning()).toBeInTheDocument()

			fireEvent.change(bonusInput, { target: { value: "5" } })
			expect(unsavedWarning()).not.toBeInTheDocument()
		})

		it("is shown after bonus columns are reordered", async () => {
			useScoresheetHandlers({
				bonuses: [
					...mockBonuses,
					{
						id: "2",
						sheet_id: "test-id",
						move_id: "1",
						name: "Second Bonus",
						score: 3
					}
				]
			})
			await loadScoresheet()

			fireEvent.click(screen.getByTestId("move-bonus-right-Test Bonus"))

			expect(unsavedWarning()).toBeInTheDocument()
		})

		it("is cleared after a successful save", async () => {
			let savedMoves = mockMoves
			server.use(
				http.get("/api/availablemoves", () =>
					HttpResponse.json(savedMoves)
				),
				http.get("/api/availablebonuses", () =>
					HttpResponse.json(mockBonuses)
				),
				http.post(
					"/api/addUpdateScoresheet/:id",
					async ({ request }) => {
						const body = (await request.json()) as {
							moves: AvailableMoves[]
						}
						savedMoves = body.moves

						return HttpResponse.json({ success: true })
					}
				)
			)
			await loadScoresheet()
			await renameMove("Saved Move")
			expect(unsavedWarning()).toBeInTheDocument()

			fireEvent.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)

			await waitFor(() =>
				expect(unsavedWarning()).not.toBeInTheDocument()
			)
			expect(screen.getByDisplayValue("Saved Move")).toBeInTheDocument()
		})

		it("is not shown for a score retyped as a different numeral of the saved value", async () => {
			useScoresheetHandlers()
			await loadScoresheet()

			fireEvent.change(screen.getByDisplayValue("10"), {
				target: { value: "10.0" }
			})

			expect(unsavedWarning()).not.toBeInTheDocument()
		})

		it("is shown for a score typed as hexadecimal text of the saved value", async () => {
			useScoresheetHandlers()
			await loadScoresheet()

			fireEvent.change(screen.getByDisplayValue("10"), {
				target: { value: "0x0A" }
			})

			expect(unsavedWarning()).toBeInTheDocument()
		})

		it("is shown for a bonus edit when saved bonuses already have a display order", async () => {
			useScoresheetHandlers({
				bonuses: [{ ...mockBonuses[0], display_order: 0 }]
			})
			await loadScoresheet()

			fireEvent.change(screen.getByDisplayValue("5"), {
				target: { value: "7" }
			})

			expect(unsavedWarning()).toBeInTheDocument()
		})

		it("is shown for an edit made while the saved data is refetching", async () => {
			let saved = false
			let refetchRequested = false
			server.use(
				http.get("/api/availablemoves", async () => {
					if (saved) {
						refetchRequested = true
						await delay(500)
					}

					return HttpResponse.json(mockMoves)
				}),
				http.get("/api/availablebonuses", () =>
					HttpResponse.json(mockBonuses)
				),
				http.post("/api/addUpdateScoresheet/:id", () => {
					saved = true

					return HttpResponse.json({ success: true })
				})
			)
			await loadScoresheet()

			fireEvent.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)
			await waitFor(() => expect(refetchRequested).toBe(true))
			fireEvent.change(screen.getByDisplayValue("Test Move"), {
				target: { value: "Edited during refetch" }
			})

			expect(unsavedWarning()).toBeInTheDocument()
		})

		it("stays after a failed save", async () => {
			useScoresheetHandlers()
			server.use(
				http.post("/api/addUpdateScoresheet/:id", () =>
					HttpResponse.json({ detail: "boom" }, { status: 500 })
				)
			)
			await loadScoresheet()
			await renameMove("Unsaved Move")

			fireEvent.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)

			await waitFor(() => expect(toast.error).toHaveBeenCalled())
			expect(unsavedWarning()).toBeInTheDocument()
		})
	})

	describe("bonus relationships", () => {
		const relationshipBonuses: AvailableBonuses[] = [
			"Air",
			"Huge",
			"Clean",
			"SuperClean"
		].map((name, index) => ({
			id: `bonus-${name}`,
			sheet_id: "test-id",
			move_id: "1",
			name,
			score: 10,
			display_order: index
		}))

		const serveRelationships = (
			saved: {
				kind: string
				bonus_name: string
				related_bonus_name: string
			}[]
		) => {
			const submitted: { body?: Record<string, any> } = {}
			useScoresheetHandlers({
				bonuses: relationshipBonuses,
				onSubmit: (body) => {
					submitted.body = body
				}
			})
			server.use(
				http.get("/api/scoresheet/test-id/bonusRelationships", () =>
					HttpResponse.json(saved)
				)
			)

			return submitted
		}

		const choose = async (
			user: ReturnType<typeof userEvent.setup>,
			picker: string,
			option: string
		) => {
			await user.click(screen.getByRole("combobox", { name: picker }))
			await user.click(screen.getByRole("option", { name: option }))
			await user.keyboard("{Escape}")
		}

		const save = (user: ReturnType<typeof userEvent.setup>) =>
			user.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)

		it("sends a chosen superset with the saved exclusion on update", async () => {
			const submitted = serveRelationships([
				{
					kind: "excludes",
					bonus_name: "Clean",
					related_bonus_name: "SuperClean"
				}
			])
			const user = userEvent.setup()
			renderScoresheet(store)
			await waitForScoresheetToLoad()
			expect(
				await screen.findByRole("combobox", { name: "Clean excludes" })
			).toHaveTextContent("SuperClean")

			await choose(user, "Huge includes", "Air")
			expect(
				await screen.findByText(/You have unsaved changes/)
			).toBeInTheDocument()
			await save(user)

			await waitFor(() =>
				expect(submitted.body?.relationships).toEqual(
					expect.arrayContaining([
						{
							kind: "includes",
							bonus_name: "Huge",
							related_bonus_name: "Air"
						},
						{
							kind: "excludes",
							bonus_name: "Clean",
							related_bonus_name: "SuperClean"
						}
					])
				)
			)
			expect(submitted.body?.relationships).toHaveLength(2)
		})

		it("shows an exclusion on both bonuses", async () => {
			serveRelationships([])
			const user = userEvent.setup()
			renderScoresheet(store)
			await waitForScoresheetToLoad()

			await choose(user, "Clean excludes", "SuperClean")

			expect(
				screen.getByRole("combobox", { name: "SuperClean excludes" })
			).toHaveTextContent("Clean")
		})

		it("does not offer a bonus as related to itself", async () => {
			serveRelationships([])
			const user = userEvent.setup()
			renderScoresheet(store)
			await waitForScoresheetToLoad()

			await user.click(
				screen.getByRole("combobox", { name: "Huge includes" })
			)

			expect(
				screen.getAllByRole("option").map((o) => o.textContent)
			).toEqual(["Air", "Clean", "SuperClean"])
		})

		it("explains superset and mutually exclusive on hover", async () => {
			serveRelationships([])
			const user = userEvent.setup()
			renderScoresheet(store)
			await waitForScoresheetToLoad()

			await user.hover(screen.getByLabelText("What Includes means"))
			expect(await screen.findByRole("tooltip")).toHaveTextContent(
				/Superset: scoring this bonus also scores/
			)
			await user.unhover(screen.getByLabelText("What Includes means"))

			await user.hover(screen.getByLabelText("What Excludes means"))
			await waitFor(() =>
				expect(screen.getByRole("tooltip")).toHaveTextContent(
					/Mutually exclusive: these bonuses cannot both be scored/
				)
			)
		})

		it("drops a deleted bonus type's relationships", async () => {
			const submitted = serveRelationships([
				{
					kind: "includes",
					bonus_name: "Huge",
					related_bonus_name: "Air"
				}
			])
			const user = userEvent.setup()
			renderScoresheet(store)
			await waitForScoresheetToLoad()
			expect(
				await screen.findByRole("combobox", { name: "Huge includes" })
			).toHaveTextContent("Air")

			await user.click(screen.getByTestId("delete-bonus-Air"))
			await save(user)

			await waitFor(() =>
				expect(submitted.body?.relationships).toEqual([])
			)
		})

		it("submits only relationships whose bonuses remain after deleting moves", async () => {
			const submitted: { body?: Record<string, any> } = {}
			const saved = [
				{
					kind: "includes",
					bonus_name: "Huge",
					related_bonus_name: "Air"
				},
				{
					kind: "excludes",
					bonus_name: "Clean",
					related_bonus_name: "SuperClean"
				}
			]
			useScoresheetHandlers({
				moves: createTwoMoves(),
				bonuses: [
					...relationshipBonuses,
					...relationshipBonuses
						.filter((bonus) =>
							["Clean", "SuperClean"].includes(bonus.name)
						)
						.map((bonus) => ({
							...bonus,
							id: `${bonus.id}-2`,
							move_id: "2"
						}))
				],
				onSubmit: (body) => {
					submitted.body = body
				}
			})
			server.use(
				http.get("/api/scoresheet/test-id/bonusRelationships", () =>
					HttpResponse.json(saved)
				)
			)
			renderScoresheet(store)
			await screen.findByRole("combobox", { name: "Huge includes" })

			fireEvent.doubleClick(screen.getAllByTestId("delete-button")[0])
			fireEvent.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)

			await waitFor(() =>
				expect(submitted.body?.relationships).toEqual([saved[1]])
			)
		})

		it("removes all relationships when the last move is deleted", async () => {
			const submitted = serveRelationships([
				{
					kind: "includes",
					bonus_name: "Huge",
					related_bonus_name: "Air"
				}
			])
			renderScoresheet(store)
			await screen.findByRole("combobox", { name: "Huge includes" })

			fireEvent.doubleClick(screen.getByTestId("delete-button"))
			fireEvent.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)

			await waitFor(() => {
				expect(submitted.body?.bonuses).toEqual([])
				expect(submitted.body?.relationships).toEqual([])
			})
		})

		it("does not offer or submit previous sheet relationships while the current sheet loads or fails", async () => {
			let release!: () => void
			const pending = new Promise<void>((resolve) => {
				release = resolve
			})
			const submitted: { body?: Record<string, any> } = {}
			useScoresheetHandlers({
				bonuses: relationshipBonuses,
				onSubmit: (body) => {
					submitted.body = body
				}
			})
			server.use(
				http.get(
					"/api/scoresheet/:id/bonusRelationships",
					async ({ params }) => {
						if (params.id === "test-id") {
							return HttpResponse.json([
								{
									kind: "includes",
									bonus_name: "Huge",
									related_bonus_name: "Air"
								}
							])
						}
						await pending

						return HttpResponse.error()
					}
				)
			)
			const { rerender } = renderWithProviders(
				<ScoresheetMoves selectedScoresheet="test-id" />,
				{ store }
			)
			expect(
				await screen.findByRole("combobox", { name: "Huge includes" })
			).toHaveTextContent("Air")
			rerender(<ScoresheetMoves selectedScoresheet="second" />)
			await waitFor(() =>
				expect(
					screen.queryByRole("combobox", { name: "Huge includes" })
				).not.toBeInTheDocument()
			)
			fireEvent.click(
				screen.getByRole("button", { name: "Update Scoresheet" })
			)
			await waitFor(() => expect(submitted.body).toBeDefined())
			expect(submitted.body).not.toHaveProperty("relationships")
			act(() => {
				release()
			})
			expect(
				await screen.findByText(
					/Bonus relationships could not be loaded/
				)
			).toBeInTheDocument()
			expect(
				screen.queryByRole("combobox", { name: "Huge includes" })
			).not.toBeInTheDocument()
		})

		it("shows the server's reason when it rejects the relationships", async () => {
			serveRelationships([])
			server.use(
				http.post("/api/addUpdateScoresheet/:id", () =>
					HttpResponse.json(
						{
							detail: "Huge includes itself through a chain of includes."
						},
						{ status: 422 }
					)
				)
			)
			const user = userEvent.setup()
			renderScoresheet(store)
			await waitForScoresheetToLoad()

			await save(user)

			await waitFor(() =>
				expect(toast.error).toHaveBeenCalledWith(
					"Huge includes itself through a chain of includes."
				)
			)
		})
	})
})
