# Court hold 28-day health check calendar (draft for approval, 3 Dec 2026)

Intent: court hold dogs are due a 28-day health check; vets should be reminded on the day, open it in Processing in one tap, and be reminded to charge it in ezyVet.

## Rules (hers)
- Next check = the same date next month, counted from the day the check was actually done (done on the 5th: next is the 5th of next month). A month with no such date (the 31st) uses the month's last day.
- Checks are Monday to Friday only: a Saturday or Sunday date moves to the Monday after.
- Vets can pick a check up ahead of time, move its date to another weekday, or remove the dog (leaves court hold).
- Her list of dogs (animal ID, location, last check or next due date) seeds the calendar. It lives in the database behind staff sign-in, never in the public repo.
- ezyVet cannot be reached from the tools: a reminder only. After Register on a Court Hold animal (Sick & Injured status "Court Hold", or any 28-day health check in Processing) ask "Charged in ezyVet?" with a tick; anything not ticked shows in the end-of-day check.

## Parts
1. Database: table court_hold_dogs (animal_id, location, next_due date, last_done date, claimed_by, active), staff read/write like other dashboard tables. Seed from her list as SQL (clipboard).
2. Dashboard (vets.html): "Court hold calendar": month view, today's list (due today + overdue, overdue highlighted), buttons Pick up / Move date / Remove, and "Open in Processing" / "Open in Sick & Injured" which carries the dogs as ?items= (same method as Pick up).
3. Processing and Sick & Injured: read the hand-off and add each dog as a 28-day health check (S&I already reads ?items=; Processing gets the same reader). Registering a 28-day check sends court_done {animal_id, done_date} to the Edge Function, which sets last_done and next_due by the rules above. A dog not in the table is ignored.
4. ezyVet reminder (both tools): tick stored on the animal record (old saved animals open as not charged), shown in the end-of-day check.

## Not included
Pushing dogs onto a vet's phone without the vet opening a tool; any ezyVet connection; anything for non-court-hold dogs.

## Approaches considered
- Calendar on the dashboard with a one-tap hand-off (chosen): works offline tools as they are, no pushing needed.
- A banner inside Processing on open that fetches today's list: needs a second Edge Function and only helps Processing; can be added later.

## Her steps when built
Run the migration SQL, paste the Edge Function, then "push it". Staff refresh the dashboard and both tools.
