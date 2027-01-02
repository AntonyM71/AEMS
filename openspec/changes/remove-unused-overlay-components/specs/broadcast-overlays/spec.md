## MODIFIED Requirements

### Requirement: Sliding containers mount children only while shown
`SlidingModal` SHALL render its children only while its `show` prop is true, removing them from the document when `show` is false.

#### Scenario: Shown
- **WHEN** `show` is true
- **THEN** the children are present in the document

#### Scenario: Hidden
- **WHEN** `show` is false
- **THEN** the children are not present in the document
