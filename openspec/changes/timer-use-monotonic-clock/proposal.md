# Proposal

## Why

The countdown adds up the time it asked to sleep (`SLEEP_INTERVAL`) instead of reading the
clock (#547). Each `sleep(0.05)` overshoots, and the once-a-second display write bit-bangs the
TM1637 with a sleep on every clock edge. Nothing else in the loop is counted, so every run lasts
longer than configured and the warning and end buzzers sound late, by an amount that depends on
the Pi and its load.

## What Changes

- The countdown measures elapsed time from a monotonic clock reading taken when it starts,
  rather than accumulating sleep intervals. Phase ends, whole-second updates and the time
  remaining all follow real time.
- The 10-second warning buzz's duration is no longer added to elapsed time by hand; the clock
  already includes it.
- `run_timer_phase` takes the phase's end time and the timer's start reading instead of a phase
  duration and an accumulated elapsed time.

## Capabilities

### Modified Capabilities

- `timer-operation`: adds a requirement that the countdown follows real elapsed time, and
  reword the whole-second reporting requirement to match.

## Impact

- **Timer**: `run_timer_phase` and `timer_task` in `Timer/src/timer.py`; tests in
  `Timer/tests/test_timer.py` simulate a slow loop with a fake clock.
- No change to the Server, Webapp, or API contract.
