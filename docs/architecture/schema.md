# Data model

Canonical schema for MuttMetrics. SQLAlchemy models live in `src/muttmetrics/models/`; Alembic migrations (#8 onward) materialize it in Postgres.

**Design split:** [ADR-001](./adr/001-derived-fields.md) — hand-entered vs derived vs system-computed-at-write columns.

## Entity relationships

```mermaid
erDiagram
    OWNER ||--o{ PET : "has"
    PET ||--o{ VISIT : "has"
    OWNER ||--o{ VISIT : "has"
    BREED ||--o{ PET : "breed_id"
    BREED ||--o{ PET : "breed_secondary_id"
    SERVICE ||--o{ VISIT : "booked_service_id"
    SERVICE ||--o{ VISIT : "actual_service_id"
    ADD_ON ||--o{ VISIT_ADD_ON : "used_on"
    VISIT ||--o{ VISIT_ADD_ON : "has"
    PET ||--o{ PHOTO : "has"
    VISIT ||--o{ PHOTO : "intake / after"

    OWNER {
        int owner_id PK
        text name
        text locale
        int visit_count "derived"
        numeric neglect_rate "derived"
    }

    PET {
        int pet_id PK
        int owner_id FK
        text species "dog or cat"
        int breed_id FK
        text name
        numeric weight_kg
        text size_band "s-xl, from weight or by eye"
        text size_source "weight|eye"
        text coat_type "fixed list per species"
        int coat_thickness "1 thin - 3 thick"
        int handling_score "1 easy - 5 very difficult"
    }

    VISIT {
        int visit_id PK
        int pet_id FK
        int owner_id FK
        date visit_date
        int actual_minutes "NOT NULL label"
        int days_since_last "system-computed"
        int predicted_min_p50 "system-computed"
        int condition_score "0 worst - 5 best"
        text status "completed|cancelled|no_show"
        timestamptz created_at "system: when saved"
    }

    BREED {
        int breed_id PK
        text species "dog or cat"
        text name_de
        int base_groom_minutes
        int matting_risk "1-5 prior"
    }

    SERVICE {
        int service_id PK
        text slug UK
        text species "NULL = all"
        int base_minutes
        numeric price_base
    }

    ADD_ON {
        int add_on_id PK
        text slug UK
        text pricing "flat|per_hour"
        numeric price_base
    }

    VISIT_ADD_ON {
        int visit_id PK,FK
        int add_on_id PK,FK
    }

    PHOTO {
        int photo_id PK
        int pet_id FK
        int visit_id FK "null for a profile photo"
        text kind "intake | after | profile"
        text storage_key "relative path on disk"
        text sha256
        timestamptz created_at
    }
```

**Navigation path:** `owner.pets` → `pet.visits` (and `owner.visits` for direct owner-level queries). Species on `pet` / `breed` / optional `service`: [ADR-004](./adr/004-species.md).

## Tables

| Table | Role | Key relationships |
|-------|------|-------------------|
| `owner` | Slow-changing client (human). Behavioural aggregates. | → many `pet`, many `visit` |
| `pet` | Slow-changing physical + temperament priors per animal (`species` dog/cat). | → `owner`, → `breed` (×2 for mixes), → many `visit` |
| `visit` | **Fact table** — one row per groom; training labels live here. `paid_with` cash / card (card once the bank is on); saving a completed visit books its income (`ledger_entry.visit_id`). | → `pet`, `owner`, → `service` (booked + actual), → many `visit_add_on` |
| `breed` | Reference priors for cold start (coat, duration, matting risk). `species` must match the pet. | ← `pet.breed_id`, `pet.breed_secondary_id` |
| `service` | Reference groom types (slug, minutes, **price floor**). | ← `visit.booked_service_id`, `visit.actual_service_id` |
| `add_on` | Technique / add-on catalog (hand stripping, etc.) ([#192](https://github.com/BOYSABIO/muttmetrics/issues/192)). | ← `visit_add_on` |
| `visit_add_on` | Which techniques were used on a visit. | → `visit`, → `add_on` |
| `ledger_entry` | **Money records** (0.12.0, [#268](https://github.com/BOYSABIO/muttmetrics/issues/268)). Append-only: triggers refuse `UPDATE` / `DELETE` / `TRUNCATE`; a mistake gets a counter-entry (`reverses_id` + `reason`). `gross = net + vat_amount` (CHECK). `group_key` ties what was saved together (split-VAT lines, an own-money payment's two halves). `counterparty` is who was paid; `counterparty_address` is required for a self-made receipt (no receipt: saved at 0 % VAT). Income from a groom carries `visit_id` (a plain number, not a foreign key: a deleted visit's reversed income stays). `external_ref`: a bank transaction ID for matching an import later. See [`money.md`](../runbooks/money.md) | → `ledger_category`, → itself (`reverses_id`), `visit_id` → `visit` (no FK), many `entry_document` |
| `ledger_category` | Expense and income categories (`kind`; income: *Grooming*, *Tips*): `name_en` in the app, `name_de` on the export, default VAT rate | ← `ledger_entry` |
| `document` | The paper behind an entry. `direction` received / issued, `kind` (receipt, invoice, self-made, …). A received one has `number` = `B-<year>-<seq>` (computed) from the moment its expense is saved, unique per year, no gaps; `external_number` is the issuer's own number. Append-only | many `document_file`, many `entry_document` |
| `document_file` | A photo, PDF or e-invoice of a document under `PHOTO_ROOT/receipts/<year>/`, added with the entry or later. Append-only | → `document` |
| `entry_document` | Which document belongs to which entry. Append-only | → `ledger_entry`, → `document` |
| `books_setting` | One row: `starts_on` (no entry before it), `bank_enabled` (also turns on card payments), `income_vat_rate` (VAT inside groom prices). Changed with `ops/books.py`; the VAT rate also in the app | none |
| `cash_count` | Each count of the cash box: `counted`, what the books `expected`, and the `difference_group` booked when they didn't match. Append-only | none |
| `fixed_cost` | Monthly fixed costs, one row per change "from this month on" (only `rent` for now, utilities included; [#229](https://github.com/BOYSABIO/muttmetrics/issues/229)). Amounts are the salon's own: set on the box with `ops/rent.py`, never in the repo | none (read by `metric_rent`) |
| `booking`, `booking_pet` | An appointment, and the pets in it, back to back (ADR-005) | → `owner`; → `pet`, → `service`, → `visit` (once groomed) |
| `photo` | One row per stored image file. Bytes live on disk under `PHOTO_ROOT`, **not** in the database ([ADR-002](./adr/002-photo-storage.md)). | → `pet` (required), → `visit` (optional — a profile photo has no visit) |

## Column groups (by table)

### `owner`

| Group | Columns |
|-------|---------|
| Hand-entered | `name`, `phone`, `email`, `locale`, `address_area`, `preferred_channel`, `client_since`, `notes` |
| Derived: computed on read ([#171](https://github.com/BOYSABIO/muttmetrics/issues/171)) | `visit_count`. The column exists, but product code counts `visit` rows instead |
| Derived: no writer yet (stay `NULL`) | `avg_rebook_days`, `neglect_rate`, `cancellation_rate`, `no_show_count`, `avg_tip_pct`, `lifetime_value`, `reliability_score` |

### `pet`

| Group | Columns |
|-------|---------|
Which fields exist, why, and the data rules (fixed lists, blank = nobody checked, change log): [`pet-data.md`](./pet-data.md). Allowed values: `src/muttmetrics/pet_vocab.py`, enforced by CHECKs.

| Group | Columns |
|-------|---------|
| Identity | `owner_id`, `name`, `species` (`dog`/`cat`, [ADR-004](./adr/004-species.md)), `breed_id`, `breed_secondary_id` ("crossed with"), `sex` (`female`/`male`/NULL), `date_of_birth`, `weight_kg` |
| Size ([ADR-001](./adr/001-derived-fields.md) amendment 2026-11) | `size_band` (`s`/`m`/`l`/`xl`) + `size_source`: `weight` = written through from `weight_kg` on PATCH (`size_band_from_weight`; `ops/backfill_size_band.py` after SQL edits), `eye` = picked by hand when there's no weight. Both NULL or both set |
| Coat | `coat_type` (dog: `smooth`/`double`/`curly`/`wire`/`silky`/`combination`; cat: `short`/`long`), `coat_thickness` (1 thin, 2 normal, 3 thick), `usual_cut` (free text) |
| Temperament (internal) | `handling_score` (1 easy … 5 very difficult), `muzzle_required`, `two_person_job`, `temperament_notes` |
| Health | `senior_flag`, `health_notes` |
| Retired 2026-11 (not in the API; dropped later) | `hair_or_fur`, `coat_density`, `undercoat`, `sheds` (implied by `coat_type`), `mobility_notes`, `vet_notes` (merged into `health_notes`), `fear_triggers[]`, `skin_conditions[]` (never in the UI) |
| Derived: computed on read ([#171](https://github.com/BOYSABIO/muttmetrics/issues/171)) | `visit_count`, `last_visit_date`. The columns exist, but product code reads `visit` rows instead |
| Derived: no writer yet (stay `NULL`) | `avg_duration_min`, `duration_stddev_min`, `typical_interval_days`, `next_due_date` |

### `visit`

| Group | Columns |
|-------|---------|
| Identity | `pet_id`, `owner_id`, `visit_date` |
| Booking | `booked_service_id`, `booking_channel`, `is_emergency`, `quoted_price` |
| System-computed at write | `days_since_last`, `predicted_min_p50`, `predicted_min_p90` |
| Intake | `condition_score` (**0 = worst … 5 = best**, or NULL), `matting_locations[]`, `fleas_or_parasites`, `arrived_wet_dirty` |
| Outcome | `actual_service_id`, `pivoted`, `pivot_reason`, `shaved_down`, `actual_minutes`, `final_price`, `tip` |
| Techniques | via `visit_add_on` → `add_on` ([#192](https://github.com/BOYSABIO/muttmetrics/issues/192); unused `add_ons[]` dropped) |
| Qualitative | `what_surprised_me`, `behaviour_this_visit` |
| For the next groom | `next_time_note`: a note to self written after this groom. A pet's current note is the one on its **last** groom (`services/next_time.py`), so saving a newer groom retires it and there is no "done" flag. Things that are always true belong in the pet's own notes |
| Status | `status`, `cancelled_hours_before` |
| System: when saved | `created_at` (set by Postgres, `DEFAULT now()`; never written by the API). **NULL = saved before 2026-11 ([#224](https://github.com/BOYSABIO/muttmetrics/issues/224)), unknown.** Compare with `visit_date` to tell a visit logged on the day from a backfilled one |

**Money on a visit (0.10.1).** Take-home is `final_price + tip`, so the three money columns mean exactly this:

| Column | Holds | Form label |
|--------|-------|------------|
| `final_price` | What the groom cost. **Never includes the tip.** | *Price for the groom (€)* |
| `tip` | The tip alone. NULL = there wasn't one | *Tip (€)* |
| `quoted_price` | What the groomer told the customer before the groom. Equal to `final_price` unless the price changed on the day | *What you told them before (€)*, shown only when *The price changed from what I told them* is ticked |

The form shows *Customer paid €X in total* under the tip as a check, and warns when one box is exactly the other plus the tip ([`money.ts`](../../frontend/src/money.ts)). Before 0.10.1 the boxes were *Final price / Tip / Quoted price*, and the total the customer paid was sometimes typed into *Final price* (tip counted twice) or into *Quoted price*. Those rows were corrected by hand on the box on 2026-11-23; a visit where quote, final and tip still don't fit together is worth checking with the groomer before reading it as a price change.

### `booking` / `booking_pet`

The groomer's calendar: plans, in their own tables ([ADR-005](./adr/005-bookings.md)). Nothing that counts grooms, hours or money reads them.

| Column | Meaning |
|--------|---------|
| `booking.day`, `start_time` | Wall clock, no time zone. The pets follow each other in `position` order; a pet's own start is computed |
| `booking.away`, `place` | Not at the salon, and where if he wrote it down (`place` only when `away`) |
| `booking.status`, `status_changed_at` | `booked`, `cancelled`, `no_show`, and when it was called off |
| `booking.created_at` | When it was written down: how far ahead clients book |
| `booking_pet.service_id`, `minutes`, `suggested_minutes` | What's planned, and what the app offered at the time |
| `booking_pet.visit_id` | The groom it became, set when that visit is saved; NULL = still open. Deleting the visit opens it again |

### `pet_change`

One row per tracked field a profile save changed (`pet_id`, `field`, `old_value`, `new_value` as text, `changed_at`). Tracked fields: `pet_vocab.TRACKED_PET_FIELDS` (structured facts only; no names or notes). Lets an analysis use what was known on a visit's date. `ON DELETE CASCADE` with the pet. SQL edits bypass it.

### `breed` / `service`

Reference tables only — no FKs to other entities. See model files for full column lists. `breed.source` is `catalog` (shipped, with priors) or `salon` (added in the shop); English names are unique per species, any capitalisation (`uq_breed_species_name_en`). `default_coat_type` and `typical_size_band` use the pet lists.

### `photo`

| Group | Columns |
|-------|---------|
| Identity | `photo_id` |
| Belongs to | `pet_id` (NOT NULL), `visit_id` (nullable), `kind` (`intake` / `after` / `profile`) |
| Where the bytes are | `storage_key` (relative, unique), `storage_backend` (default `local`) |
| What the bytes are | `content_type`, `byte_size`, `sha256` |
| When | `created_at` (timestamptz, needed for retention and the orphan sweep) |

Constraints: `kind` is checked; a `profile` photo must have no `visit_id` while `intake` / `after` must have one; `byte_size > 0`. Foreign keys deliberately have **no `ON DELETE CASCADE`** — Postgres cannot delete files, so a cascade would strand bytes on disk. Deletion goes through `ops/photo_purge.py` (see [`photos.md`](../runbooks/photos.md)).

**History:** `visit.intake_photos` / `after_photos` (`TEXT[]` of URLs) were removed in [#98](https://github.com/BOYSABIO/muttmetrics/issues/98) once the SPA wrote only to this table.

## Read models (metrics)

Metrics are **SQL functions** (plus one constants view), not tables ([ADR-003](./adr/003-metric-views.md), [#170](https://github.com/BOYSABIO/muttmetrics/issues/170)). Each takes an inclusive date range, so the same definition serves a week, a month or any custom range. Definitions are in [`analytics.md`](../runbooks/analytics.md).

| Object | Kind | Returns |
|--------|------|---------|
| `metric_constants` | one-row view | `min_n`, the small-sample threshold (5) |
| `metric_summary(p_start, p_end)` | function | visit count, minutes, revenue, overall €/hour |
| `metric_rent(p_start, p_end)` | function | per calendar month touching the range: its rent, its whole-month take-home, the day the rent was covered (2026-11, #229) |
| `metric_eur_per_hour(p_start, p_end)` | function | €/hour by `condition_score`, with every shave-down in one cell (2026-11-14) |
| `metric_pivot_rate` / `metric_overrun` / `metric_p90_miss` `(p_start, p_end)` | functions | timing checks against the stored prediction |
| `metric_utilization(buffer_minutes, p_start, p_end)` | function | one row per day: planned vs actual vs buffer |
| `metric_utilization_weeks(buffer_minutes, p_start, p_end)` | function | the per-day rows grouped by ISO week ([#178](https://github.com/BOYSABIO/muttmetrics/issues/178)) |

## Implementation notes

- **Arrays:** list fields use Postgres `ARRAY(Text)`, not JSON (`fear_triggers`, `matting_locations`, etc.). Techniques use `visit_add_on`, not an array on `visit`.
- **CHECK constraints** (initial migration #8, species in [#190](https://github.com/BOYSABIO/muttmetrics/issues/190)): `pet.handling_score` 1–5; `pet.species` / `breed.species` ∈ `dog`, `cat`; `service.species` NULL or those values; `visit.condition_score` 0–5; `visit.behaviour_this_visit` 1–5; `visit.status` ∈ `completed`, `cancelled`, `no_show`. Postgres rejects invalid values even if application code bugs — e.g. `condition_score = 99` fails with `ck_visit_condition_score`.
- **Scales (locked [#123](https://github.com/BOYSABIO/muttmetrics/issues/123)):** `visit.condition_score` — **0 = worst** coat / hardest job, **5 = best** / easiest, NULL = not assessed. `pet.handling_score` — **1 = easy** on the table, **5 = hardest**, NULL = unknown (rules prior treats **3** as neutral).
- **Query indexes** (migration `bba4e6f67c96`, issue #9; renamed in #190): FK columns on `pet` and `visit`, plus `visit.visit_date` — for owner/pet listings, visit history, day packing, and service-mix queries.
- **Required columns:** `owner.name`, `pet.name`, `pet.species`, `visit.visit_date`, `visit.actual_minutes`.
- **Service prices:** `service.price_base` is an optional catalog **floor**. Committed seed leaves it NULL; a gitignored `data/private/pricing.json` overlay fills it locally. Size bands live on `pet` (species-aware); on-the-spot charge on `visit.quoted_price` / `final_price` / `tip`.
- **Migrations:** Alembic — `alembic upgrade head` applies schema. See [`CONTRIBUTING.md`](../../CONTRIBUTING.md).
- **Seed:** `python -m muttmetrics.seed` upserts breeds + services + add-ons (idempotent).

### Indexes (issue #9)

| Index | Table | Column | Query path |
|-------|-------|--------|------------|
| `ix_pet_owner_id` | pet | `owner_id` | List pets per owner |
| `ix_pet_breed_id` | pet | `breed_id` | Breed analytics |
| `ix_pet_breed_secondary_id` | pet | `breed_secondary_id` | Mix breeds |
| `ix_visit_pet_id` | visit | `pet_id` | Pet visit history; recompute pet stats |
| `ix_visit_owner_id` | visit | `owner_id` | Owner visit history; recompute owner stats |
| `ix_visit_visit_date` | visit | `visit_date` | Day view, date-range filters |
| `ix_visit_booked_service_id` | visit | `booked_service_id` | Booked service mix |
| `ix_visit_actual_service_id` | visit | `actual_service_id` | Actual outcome / pivot analysis |

## Source

| Model | File |
|-------|------|
| `AddOn` | `src/muttmetrics/models/add_on.py` |
| `VisitAddOn` | `src/muttmetrics/models/visit_add_on.py` |
| `Owner` | `src/muttmetrics/models/owner.py` |
| `Pet` | `src/muttmetrics/models/pet.py` |
| `Visit` | `src/muttmetrics/models/visit.py` |
| `Breed` | `src/muttmetrics/models/breed.py` |
| `Service` | `src/muttmetrics/models/service.py` |
