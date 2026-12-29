import { test, expect } from "@playwright/test"
import { Client } from "pg"
import { BACKEND_URL } from "./helpers/apiProxy"

const CONNECTION_STRING =
	process.env.CONNECTION_STRING ||
	"postgresql://postgres:postgres@localhost:5432/postgres"

// Simulates what a Postgres restart does to the server's connection pool:
// every pooled connection is killed server-side while the server keeps
// holding it. With pool_pre_ping the dead connections are discarded on
// checkout; without it the first request after the kill fails with a 500.
test.describe("database connection resilience", { tag: "@api" }, () => {
	// Killing connections is global to the database, so don't run alongside
	// other tests in the same worker pool that expect stable connections.
	test.describe.configure({ mode: "serial" })

	test("API keeps working after pooled DB connections are killed", async ({
		request
	}) => {
		// Warm the pool so the server holds at least one idle connection.
		const warm = await request.get(`${BACKEND_URL}/competition/`)
		expect(warm.status()).toBe(200)

		const admin = new Client({ connectionString: CONNECTION_STRING })
		await admin.connect()
		try {
			// Only idle backends: these are the pooled connections. Leaves
			// active queries from concurrent tests alone.
			const killed = await admin.query(
				`SELECT pg_terminate_backend(pid)
				 FROM pg_stat_activity
				 WHERE datname = current_database()
				   AND pid <> pg_backend_pid()
				   AND state = 'idle'`
			)
			expect(killed.rowCount).toBeGreaterThan(0)
		} finally {
			await admin.end()
		}

		const response = await request.get(`${BACKEND_URL}/competition/`)
		expect(response.status()).toBe(200)
		expect(Array.isArray(await response.json())).toBe(true)
	})
})
