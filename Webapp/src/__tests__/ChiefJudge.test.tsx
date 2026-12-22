import { screen } from "@testing-library/react"
import ChiefJudge from "../pages/ChiefJudge"
import { renderWithProviders } from "../testUtils"

jest.mock("../components/roles/chiefJudge/WebSocketConnections", () => {
	const createSocket = () => ({
		on: jest.fn(),
		off: jest.fn(),
		emit: jest.fn(),
		disconnect: jest.fn(),
		connected: true
	})

	return {
		connectWebRunStatusSocket: jest.fn(createSocket),
		connectTimerSocket: jest.fn(createSocket),
		connectCurrentScoreStatusSocket: jest.fn(createSocket),
		connectBroadcastControlSocket: jest.fn(createSocket)
	}
})

describe("ChiefJudge Page", () => {
	it("renders chief judge component", async () => {
		renderWithProviders(<ChiefJudge />)

		expect(
			await screen.findByTestId("loading-skeleton")
		).toBeInTheDocument()
	})
})
