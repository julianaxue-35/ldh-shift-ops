# Pick up keeps its urgency in Sick & Injured (approved 30 Nov 2026)

Intent: a case picked up on the dashboard arrives in Sick & Injured still marked Emergency, Urgent or Routine, so the sickest are seen first.

- Dashboard hand-off sends the case's tier (red_flag / urgent / routine).
- S&I shift list: EMERGENCY section on top, URGENT next, then routine and revisits grouped by room as now. Sections show only when occupied; inside them, sorted by room.
- An animal already on the list moves up (never duplicated); the higher level wins.
- Registered animals go to Completed as now. Report imports and hand-added animals are routine. Exported notes unchanged.
- Not included: changing the level by hand in S&I; asking the vet to retype anything.

Approaches: send the tier with the hand-off (chosen) vs. vets re-selecting it in S&I (extra work, rejected).
