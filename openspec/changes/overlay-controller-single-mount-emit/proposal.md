# Proposal

## Why

The overlay controller emits its `broadcast_control` state twice when it mounts (#527). The mount
effect emits once, buffered on the stream socket until it connects. The request counter then
treats that socket's own first `connect` as a request, so the effect runs again and emits the
same state. Every subscriber receives a redundant broadcast on each controller mount.

## What Changes

- The request counter ignores the stream socket's first `connect`. The buffered mount-time emit
  already goes out on that connect, so the bump adds nothing. Later connects (reconnects) are
  still counted, so a request lost during a reconnect race is still answered (#505).
- The head judge selection stream shares the counter and gets the same fix.

## Capabilities

### Modified Capabilities
- `broadcast-overlays`: the controller's answer to connect-time requests excludes its own first connect.

## Impact

`Webapp/src/redux/services/streamingApi.ts` (`countRequests`). No API or server change.
