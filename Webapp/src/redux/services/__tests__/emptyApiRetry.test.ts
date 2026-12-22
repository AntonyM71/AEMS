import { http, HttpResponse } from "msw"
import { server } from "../../../mocks/server"

describe("emptySplitApi retries", () => {
	it("does not retry a 409 response in production", async () => {
		process.env.NEXT_PUBLIC_ENV = "prod"
		let requests = 0
		server.use(
			http.get("*/locked", () => {
				requests += 1

				return HttpResponse.json({ detail: "locked" }, { status: 409 })
			})
		)

		const { emptySplitApi } = await import("../emptyApi")
		const api = emptySplitApi.injectEndpoints({
			endpoints: (build) => ({
				locked: build.query<unknown, void>({ query: () => "locked" })
			})
		})
		const { setupStore } = await import("../../store")
		const store = setupStore() as unknown as {
			dispatch: (a: unknown) => Promise<{ error?: unknown }>
		}
		const result = await store.dispatch(
			api.endpoints.locked.initiate() as never
		)

		expect(result.error).toMatchObject({ status: 409 })
		expect(requests).toBe(1)
	})
})
