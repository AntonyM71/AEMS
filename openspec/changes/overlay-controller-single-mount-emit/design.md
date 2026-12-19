# Design

Debounce the controller's emit effect with a plain `setTimeout` and cleanup, 100 ms.

Rejected: skipping the request counter's first `connect` (the first attempt). A real browser showed it removes nothing, because the controller's own request is relayed back to its request-count socket and counted as well. Counting stays as it is, so the #505 reconnect-race coverage is untouched.

Rejected: skipping a re-send of an identical payload. It would also drop a genuine display request that arrives while the state is unchanged.

Latency: every picker or toggle change reaches displays 100 ms later. That is below what an operator can perceive.
