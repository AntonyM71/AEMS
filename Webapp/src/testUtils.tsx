import { configureStore, EnhancedStore, Store } from "@reduxjs/toolkit"

import { render, RenderOptions, waitFor } from "@testing-library/react"

import React, { JSX, PropsWithChildren } from "react"
import { Provider } from "react-redux"
import { competitionInitialState } from "./redux/atoms/competitions"
import { scoringInitialState } from "./redux/atoms/scoring"
import { utilitiesInitialState } from "./redux/atoms/utilities"
import { aemsApi } from "./redux/services/aemsApi"
import { rootReducer, RootState } from "./redux/store"
// This type interface extends the default options for render from RTL, as well
// as allows the user to specify other things such as initialState, store.
type DeepPartial<T> = {
	[P in keyof T]?: DeepPartial<T[P]>
}

interface ExtendedRenderOptions extends Omit<RenderOptions, "queries"> {
	preloadedState?: DeepPartial<RootState>
	store?: Store
}
const baseState: Partial<RootState> = {
	competitions: competitionInitialState,
	score: scoringInitialState,
	utilities: utilitiesInitialState
}

// Shallow-merge each slice of the preloaded state over the defaults so a test
// can override just the fields it cares about.
const mergeState = (
	base: Partial<RootState>,
	overrides: DeepPartial<RootState>
): Partial<RootState> => {
	const keys = Object.keys(base).concat(
		Object.keys(overrides).filter((key) => !(key in base))
	)
	const merged: Record<string, unknown> = {}
	keys.forEach((key) => {
		merged[key] = {
			...(base as Record<string, object>)[key],
			...(overrides as Record<string, object>)[key]
		}
	})

	return merged as Partial<RootState>
}

export const renderWithProviders = (
	ui: React.ReactElement,
	{
		preloadedState = {},
		// Automatically create a store instance if no store was passed in
		store = configureStore({
			reducer: rootReducer,
			middleware: (getDefaultMiddleware) =>
				getDefaultMiddleware().concat(aemsApi.middleware),
			preloadedState: mergeState(baseState, preloadedState)
		}),
		...renderOptions
	}: ExtendedRenderOptions = {}
): { store: EnhancedStore<RootState> } & Pick<
	ReturnType<typeof render>,
	"container" | "rerender" | "unmount"
> => {
	const Wrapper = ({ children }: PropsWithChildren<unknown>): JSX.Element => (
		<Provider store={store}>{children}</Provider>
	)

	// Return an object with the store and all of RTL's query functions
	return {
		store: store as EnhancedStore<RootState>,
		...render(ui, { wrapper: Wrapper, ...renderOptions })
	}
}

/** Waits until the rendered components' API requests have all finished. */
export const waitForQueriesToSettle = (
	store: Pick<Store<Pick<RootState, "aemsApi">>, "getState">
): Promise<void> =>
	waitFor(() => {
		const statuses = Object.values(store.getState().aemsApi.queries).map(
			(query) => query?.status
		)
		expect(statuses).not.toHaveLength(0)
		expect(statuses).not.toContain("pending")
	})

export const closestPaper = (el: HTMLElement): Element | null =>
	// eslint-disable-next-line testing-library/no-node-access
	el.closest(".MuiPaper-root")
