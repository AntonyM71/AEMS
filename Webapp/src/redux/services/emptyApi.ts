// Or from '@reduxjs/toolkit/query' if not using the auto-generated hooks
import {
	createApi,
	fetchBaseQuery,
	retry,
	type FetchBaseQueryError
} from "@reduxjs/toolkit/query/react"
import { serverClock } from "../../utils/serverClock"

const rawBaseQuery = fetchBaseQuery({
	baseUrl: process.env.NEXT_PUBLIC_API_URL_DEV ?? "/api/"
})

const baseQueryWithServerClock: typeof rawBaseQuery = async (
	args,
	api,
	extraOptions
) => {
	const result = await rawBaseQuery(args, api, extraOptions)
	serverClock.calibrateFromFirstDateHeader(
		result.meta?.response?.headers.get("date")
	)

	return result
}

const maxRetries = process.env.NEXT_PUBLIC_ENV === "prod" ? 5 : 0

// 4xx answers (e.g. 409 for a locked run) are final; only transient failures are worth retrying
const isRetryable = (status: FetchBaseQueryError["status"]): boolean =>
	typeof status !== "number" ||
	status >= 500 ||
	status === 408 ||
	status === 429

// initialize an empty api service that we'll inject endpoints into later as needed
export const emptySplitApi = createApi({
	reducerPath: "aemsApi",
	tagTypes: ["HeatInfo"],
	baseQuery: retry(baseQueryWithServerClock, {
		retryCondition: (error, _args, { attempt }) =>
			attempt <= maxRetries &&
			isRetryable((error as FetchBaseQueryError).status)
	}),
	endpoints: () => ({})
})
