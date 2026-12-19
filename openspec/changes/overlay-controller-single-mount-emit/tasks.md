# Tasks

## 1. Fix

- [x] 1.1 In `countRequests`, do not count the socket's first `connect`; count every later one
- [x] 1.2 Add a controller test that counts `broadcast_control` emits across mount and first connect, and one that a reconnect and a display request each still cause a re-emit
