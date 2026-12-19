# Tasks

## 1. Fix

- [x] 1.1 Debounce the controller's emit effect by 100 ms so a burst of triggers sends the latest state once
- [x] 1.2 Make the test socket double relay `request_*` events back to the sender, as the server does
- [x] 1.3 Add controller tests: one send on mount with connect and echoed request, one more send per display request, one send after a burst of changes
