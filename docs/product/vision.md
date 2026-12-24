# MuttMetrics — vision

Public product framing for this repo. Deep design notes stay local; **what to build next** lives in [milestones](https://github.com/BOYSABIO/muttmetrics/milestones) and [issues](https://github.com/BOYSABIO/muttmetrics/issues).

## Thesis

A single-groomer salon caps its day because job duration is unpredictable. MuttMetrics converts that **variance tax** back into capacity by predicting a **duration range (P50 / P90)** per booking and packing the day against the sum of those ranges — not a single guess.

Own the structured dog/visit data. Everything valuable in this project is a read on that data.

## Adoption path

Start from an **empty database**. Grow row-by-row as grooms happen — that is the only low-friction way for a working groomer to adopt.

- **Not the plan:** evening Excel/CSV backfills of historical grooms as the primary path
- **The plan:** after each groom, a **lightweight on-job form** (phone browser) writes a visit row
- **CSV import** stays an optional escape hatch later if bulk load is ever needed — not how we start

Compliance (visit rows actually exist) is the product gate. Fancy UI and booking come after that loop is real.

## Near-term goals (build order)

1. **Canonical schema** — owner / dog / visit (+ breed, service priors) — done for M1
2. **Capture** — FastAPI `POST /visits` + React phone SPA; every completed groom becomes a row
3. **Rules-based P50/P90** — honest breed-based cold start before any ML; log prediction error from day one
4. **Analytics** — overrun, pivots, €/hour by condition — findings the groomer can act on
5. **Day packing** — “can I take a third dog?” against summed P90

**Amendment (2026-10-06):** The rules prior may key off breed for cold start. Later fitted predictions (M7) should not *require* breed — **coat, size, and temperament/handling** (plus visit context) are the intended primary drivers, especially for mixes. See [#121](https://github.com/BOYSABIO/muttmetrics/issues/121).

**Amendment (2026-10-07):** Between M4 and M5 sits **[M4.5 — Data clarity & ops hygiene](https://github.com/BOYSABIO/muttmetrics/milestone/13)**: lock groomer-facing scales (e.g. `condition_score` 0 = worst … 5 = best, [#123](https://github.com/BOYSABIO/muttmetrics/issues/123)), scripts discoverability, and a later ops-tree overhaul. **Do not** turn the visit form into a dog/owner CRM; enrich via maintainer tools when needed ([#127](https://github.com/BOYSABIO/muttmetrics/issues/127), [#117](https://github.com/BOYSABIO/muttmetrics/issues/117)). Empty nullable columns are fine; ambiguous labels are not. Recompute/derived jobs wait until there is data worth recomputing.

**Amendment (2026-10-07, evening):** After thin capture works, the bottleneck is **incomplete entity rows** (dog/owner), not missing charts. **[M4.75 — Dog/owner directory](https://github.com/BOYSABIO/muttmetrics/milestone/14)** ([#117](https://github.com/BOYSABIO/muttmetrics/issues/117)): same product shell, **separate areas** — Visits (unchanged capture) vs Directory (profiles + safe edits). That is hand backfill for a shop with **no Excel history** (M2 CSV stays deferred). M5 renamed to **fact-table metric stubs (SQL)** — definitions/scripts, not a BI milestone; in-app analytics later ([#130](https://github.com/BOYSABIO/muttmetrics/issues/130)). Do not rush M6/M7 “for when data is ready” while enrichment is still SQL-only and only the maintainer can practically thicken rows.

**Amendment (2026-10-10):** M4.75 Directory **shipped** (API [#131](https://github.com/BOYSABIO/muttmetrics/issues/131)/[#132](https://github.com/BOYSABIO/muttmetrics/issues/132), SPA [#138](https://github.com/BOYSABIO/muttmetrics/issues/138)–[#140](https://github.com/BOYSABIO/muttmetrics/issues/140), UX polish [#149](https://github.com/BOYSABIO/muttmetrics/issues/149)/[#150](https://github.com/BOYSABIO/muttmetrics/pull/150)). Enrichment default is Directory; SQL remains an escape hatch ([`enrichment.md`](../runbooks/enrichment.md), [#141](https://github.com/BOYSABIO/muttmetrics/issues/141)). Epic [#117](https://github.com/BOYSABIO/muttmetrics/issues/117) **closed** 2026-10-12.

**Adoption loop (locked):** **First visit** creates the client row with minimal fields (name, minutes, service, money). **Later offline**, thicken dog/owner in Directory — not mid-groom CRM homework.

**M4.75 follow-ons (not blocking #117):** responsive wide Directory for maintainer desk + breed UX ([#151](https://github.com/BOYSABIO/muttmetrics/issues/151)); long-term **select-or-create** controlled vocabularies for categorical enrichment ([#152](https://github.com/BOYSABIO/muttmetrics/issues/152)). Visit capture stays phone-first.

**Amendment (2026-10-12):** **[M5 — First Real Numbers](https://github.com/BOYSABIO/muttmetrics/milestone/6)** ([#159](https://github.com/BOYSABIO/muttmetrics/issues/159)) replaces the old “SQL stubs only / no in-app analytics yet” posture for this phase. After thin capture and Directory enrichment, the bottleneck is **motivation to log**. M5 ships a groomer-facing weekly view (dogs, hours, money) **before** data is dense — on purpose, as the payoff for logging — with every number defined in [`analytics.md`](../runbooks/analytics.md) ([#126](https://github.com/BOYSABIO/muttmetrics/issues/126)), tested on fixtures ([#16](https://github.com/BOYSABIO/muttmetrics/issues/16)), and read from views ([#155](https://github.com/BOYSABIO/muttmetrics/issues/155); range functions since [#170](https://github.com/BOYSABIO/muttmetrics/issues/170)). Deeper salon-insights home ideas remain icebox ([#130](https://github.com/BOYSABIO/muttmetrics/issues/130)); M5 is the narrow weekly payoff, not a BI suite.

**Amendment (2026-10-16, #157):** Responsive shell — phone column preserved for capture; wide screens use page width for Clients + This week. **Landing:** open on **This week** (dashboard home). Capture is an action (**+** → visit flow), not a peer tab. **Clients** (dog/owner directory) is one secondary header link. Capture UI stays phone-width even on a laptop.

**Amendment (2026-12-24):** The groomer asked for a calendar, so booking is no longer a non-goal as a whole: **0.14.0 ships a week he fills in by hand** ([ADR-005](../architecture/adr/005-bookings.md), the first step of the [#44](https://github.com/BOYSABIO/muttmetrics/issues/44) path bet). It earns its place as data, too: planned against actual time, cancellations, no-shows, lead time. Clients still book by message; online booking, reminders and automation stay later ambition.

Stack for that path: Python, Postgres, SQLAlchemy, Alembic, FastAPI. Groomer capture UI path (teach + build): **A** thin HTML/Jinja ([#63](https://github.com/BOYSABIO/muttmetrics/issues/63)) → **B** Vite + React + TS SPA ([#69](https://github.com/BOYSABIO/muttmetrics/issues/69)) → **C** Next graduate for owner surfaces ([#41](https://github.com/BOYSABIO/muttmetrics/issues/41)). Same Python API throughout.

**Amendment (2026-09-24):** Stage **A** is retired — Jinja `/capture` removed in [#86](https://github.com/BOYSABIO/muttmetrics/issues/86). **B** (React SPA) is the only groomer capture UI. **C** remains later for owner surfaces.

**OpenAPI `/docs`** is the maintainer’s API test console — not the groomer’s salon UI.

## Non-goals (for now)

These are **not** what MuttMetrics is *today*, and they are not the next milestones:

- **Online** booking: clients picking slots, confirmations, reminders (the groomer's own calendar shipped in 0.14.0, see the amendment above)
- Invoicing, payments, deposits
- WhatsApp/SMS CRM or blast messaging
- Becoming a full salon OS before capture + prediction work

“Non-goal for now” ≠ “never.” See **Later ambition** below.

If scheduling is built later, it is built **in-house**, with MuttMetrics still owning duration intelligence, rather than bolted onto a third-party salon suite.

## Later ambition

Longer-range ideas are kept deliberately general here. The concrete ones sit in the **M10 — Icebox** milestone, so they stay out of the way of the capture-first path.

- **Scheduling that uses the ranges:** duration predictions feeding how the day is actually booked.
- **Richer inputs:** intake photos and condition, and fitted models once there's enough data to beat the rules — scoring from coat/size/temperament without requiring breed ([#121](https://github.com/BOYSABIO/muttmetrics/issues/121)).
- **An owner-facing layer:** built on the same data, only after capture and prediction work.
- **Beyond one shop:** only if the single-shop loop is proven.

The end state is an **intelligence layer on owned data**, not a salon suite.

## How to read the repo

| Artifact | Use |
|----------|-----|
| This file | Why the project exists; boundaries; long-range ambition |
| GitHub milestones / issues | What to do next |
| `docs/architecture/adr/` | Engineering decisions (stack, schema policies, …) |
| README | Setup and one-line pitch |

## Success signals

- Visit rows actually get entered after grooms (phone form, not spreadsheet homework)
- Dog/owner profiles can be thickened in **Directory** without SQL (hand backfill when there was never Excel)
- Predicted ranges exist and calibration is measurable
- Schedule decisions use P90, not a hard “max 2 forever”
- Scope stays on data + prediction first; booking/invoicing/UI polish after capture + enrichment are real
