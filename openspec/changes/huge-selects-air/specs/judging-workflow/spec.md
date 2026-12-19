# Spec Delta

## ADDED Requirements

### Requirement: Scoring Huge also scores Air where Air is worth points
When a judge scores the Huge bonus on a scored move, the system SHALL also score that move's Air bonus, provided the move has an Air bonus with a score above zero and Air is not already scored on it. A move whose Air bonus is worth zero (such as Space Godzilla) SHALL NOT have Air scored by Huge. Air SHALL remain toggleable on its own, and removing Huge SHALL NOT remove Air.

#### Scenario: Huge selects Air
- **WHEN** a judge taps Huge on a move whose Air bonus is worth points
- **THEN** both Huge and Air are scored on that move

#### Scenario: Space Godzilla keeps Air off
- **WHEN** a judge taps Huge on Space Godzilla, whose Air bonus is worth 0
- **THEN** only Huge is scored

#### Scenario: Removing Huge keeps Air
- **WHEN** a judge taps an already-scored Huge on a move that also has Air scored
- **THEN** Huge is removed and Air remains scored
