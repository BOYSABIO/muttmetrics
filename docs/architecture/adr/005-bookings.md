# Architecture Decision Record

## ADR-005: Bookings are plans, visits are facts

- **Status:** Accepted
- **Date:** 2026-12-24
- **Context:** The groomer asked for a calendar to see his week. Until now booking was a non-goal ([vision](../../product/vision.md)): MuttMetrics tells a booking system how long to block, it isn't one. In [#44](https://github.com/BOYSABIO/muttmetrics/issues/44) (2026-10-14) the bet was that booking would start as a **calendar the groomer fills in by hand** and automate later. This is that first step. It also produces data nothing else does: what was planned against what happened, cancellations, no-shows, how far ahead clients book.

### Decision

1. **Two new tables, not a status on `visit`.** `visit` is one groom that happened: `actual_minutes` is required, and hours, money, metrics and the books all read it. A planned row in there would have to be kept out of every query, forever. A `booking` never counts as anything.

2. **One booking = one owner, one start, one or more pets in order** (`booking` + `booking_pet`). Clients with several pets nearly always want them back to back. A pet's own start isn't stored: it's the booking's start plus the minutes before it, so moving the booking or changing the first pet's length can't leave the second one behind.

3. **A groom closes its booking by itself.** Saving a visit links it to an open booking for the same pet on the same day (`booking_pet.visit_id`), wherever the visit was started. "Done" is that link, not a status somebody sets. Deleting the visit opens the booking again (`ON DELETE SET NULL`).

4. **Status is only about not happening:** `booked`, `cancelled`, `no_show`, for the whole booking. *Late* ("not logged") is derived from the day. If one of two dogs stays home, it's taken off the booking.

5. **Wall-clock times.** `day` and `start_time` have no time zone, like `visit.visit_date`. One salon, one clock; summer time can't move an appointment.

6. **What was planned stays comparable.** `minutes` is what he planned, `suggested_minutes` what the app offered at the time. A linked visit takes `booked_service_id` from the booking, and `pivoted` is set at write time from booked against done, as decided in [#188](https://github.com/BOYSABIO/muttmetrics/issues/188).

7. **Where is a yes/no plus a free text** (`away`, `place`). That it isn't at the salon is what matters for the day; the list of places grows from what he types.

8. **Overlaps are shown, not refused.** He knows his day better than the app does.

### Not in here

Online booking, messages or reminders to clients, deposits, calendar sync, other appointments (days off). The day packer ([#36](https://github.com/BOYSABIO/muttmetrics/issues/36)) and the emergency insert ([#37](https://github.com/BOYSABIO/muttmetrics/issues/37)) can read these tables when there's a model worth asking.

### Consequences

- `visit.pivoted` is filled only for visits that had a booking with a service; NULL still means "unknown". `metric_pivot_rate` divides by **all** visits, so it reads low until most grooms are booked first. Don't show it before that's changed.
- A groom logged on another day than it was booked doesn't close the booking; moving the booking does.
- Two bookings for one pet on one day close in order of time.
