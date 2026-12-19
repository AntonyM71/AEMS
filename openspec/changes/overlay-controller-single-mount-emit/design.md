# Design

Skip the first `connect` inside `countRequests` with a local flag. Alternatives rejected: dropping
the controller's mount emit (loses the guarantee that the state goes out on first connect, and
the head judge hook relies on the same emit), or comparing emitted states in the controller
(would also suppress genuine requests carrying identical state).
