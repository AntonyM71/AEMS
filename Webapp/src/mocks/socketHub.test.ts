import { socketHub } from "./socketHub"

beforeEach(() => socketHub.reset())

describe.each(["broadcast_control", "chief_judge_selection"] as const)(
	"%s socket relay",
	(channel) => {
		it.each([false, true])(
			"relays requests to other sockets with echo enabled: %s",
			(echo) => {
				if (echo) {
					socketHub.enableEcho(channel)
				}
				const sender = socketHub.connect(channel)
				const receiver = socketHub.connect(channel)
				const senderListener = jest.fn()
				const receiverListener = jest.fn()
				const event = `request_${channel}`
				sender.on(event, senderListener)
				receiver.on(event, receiverListener)

				sender.emit(event, "payload")

				expect(senderListener).not.toHaveBeenCalled()
				expect(receiverListener).toHaveBeenCalledWith("payload")
			}
		)

		it("continues to echo state to the sender and other sockets", () => {
			socketHub.enableEcho(channel)
			const sender = socketHub.connect(channel)
			const receiver = socketHub.connect(channel)
			const senderListener = jest.fn()
			const receiverListener = jest.fn()
			sender.on(channel, senderListener)
			receiver.on(channel, receiverListener)

			sender.emit(channel, "state")

			expect(senderListener).toHaveBeenCalledWith("state")
			expect(receiverListener).toHaveBeenCalledWith("state")
		})
	}
)
