# Proposal

## Why

The overlay controller sends its `broadcast_control` state several times when it mounts (#527). In a real browser it sends the same state three times as soon as its socket connects, then once more about 100 ms later. The extra sends come from the controller's effect re-running on early state settling, on the request-count socket's own `connect`, and on the controller's own state request, which the server relays back to it. Every subscriber receives each redundant broadcast on every controller mount.

## What Changes

- The controller waits 100 ms after the last trigger before sending its state, then sends only the latest state. A burst of triggers produces one send.
- A genuine display request is still answered, 100 ms later. The request counter and its `connect` counting (#505) are unchanged, so a request lost during a reconnect race is still covered.

## Capabilities

### Modified Capabilities
- `broadcast-overlays`: the controller sends its state once per burst of triggers.

## Impact

`Webapp/src/components/broadcast/controller.tsx` (the emit effect). The shared test socket double now relays `request_*` events back to the sender, as the server does. No API or server change.
