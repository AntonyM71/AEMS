# Spec Delta

## MODIFIED Requirements

### Requirement: Display pages recover the current control state on connect
Every client that subscribes to the broadcast control stream SHALL request the current control state each time its `/broadcast_control` connection is established, including after a reconnect. An open overlay controller SHALL answer each request by emitting its current broadcast_control state again. With no controller open, the requester SHALL keep the default control state. The controller SHALL send its state once per burst of triggers, 100 ms after the last trigger and carrying the latest state, so that mounting, its sockets connecting and its own request being relayed back produce a single send.

#### Scenario: Arena page reloads while the controller sits idle in Follow mode
- **WHEN** the controller is idle in Follow head judge mode, a head judge screen is on an athlete, and the arena page is reloaded
- **THEN** the arena page recovers `followHeadJudge` from the controller, requests the head judge's position, and shows the head judge's athlete

#### Scenario: Arena page reloads while the controller sits idle in Manual mode
- **WHEN** the controller has an athlete selected in Manual mode and is idle, and the arena page is reloaded
- **THEN** the arena page shows that athlete once it reconnects, without anyone touching the controller

#### Scenario: No controller is open
- **WHEN** a display page connects and requests the control state, and no controller is open
- **THEN** the display page keeps showing the default control state

#### Scenario: Controller mounts and its sockets connect
- **WHEN** the overlay controller mounts and its broadcast sockets connect, including its own state request being relayed back to it
- **THEN** the controller has sent its state exactly once

#### Scenario: Controller state changes in quick succession
- **WHEN** the operator changes the controller's state several times within 100 ms
- **THEN** the controller sends its state once, carrying the final state

#### Scenario: A display requests the state
- **WHEN** a display page requests the control state while the controller is idle
- **THEN** the controller sends its current state once more
