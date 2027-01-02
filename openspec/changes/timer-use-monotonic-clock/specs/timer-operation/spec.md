## ADDED Requirements

### Requirement: The countdown follows real elapsed time
The Timer SHALL measure elapsed time from a monotonic clock reading taken when the countdown starts, not by summing the intervals it asked to sleep. Phase boundaries, the 10-second warning buzz and the final buzz SHALL occur at the configured times however long each pass of the countdown loop or each display update takes, to within one loop interval.

#### Scenario: Slow loop passes
- **WHEN** each pass of the countdown loop takes longer than its sleep interval, for example because of display writes
- **THEN** each phase still ends at its configured elapsed time, not later

#### Scenario: Full countdown with a slow loop
- **WHEN** a full countdown runs with every loop pass taking longer than requested
- **THEN** the final "finished" status and double buzz occur at the configured total duration, to within one loop interval

## MODIFIED Requirements

### Requirement: A running countdown reports time remaining on every whole second
While a countdown phase is running, the Timer SHALL broadcast a "running" status at the start of the phase and again every time the real elapsed time crosses a new whole second, each carrying the seconds remaining until the countdown's total duration.

#### Scenario: Two seconds elapse during a phase
- **WHEN** a countdown phase runs for two full seconds without cancellation
- **THEN** the Timer broadcasts at least one "running" status at phase start and one for each whole second reached, each with the correctly decreasing time remaining
