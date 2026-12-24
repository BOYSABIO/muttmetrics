/**
 * Every call the SPA makes to the API, in one place (#180).
 *
 * Components import functions from here and never call `fetch` themselves, so
 * the API-key header, error handling and response types can't drift between
 * screens. The Vite proxy forwards `/api/*` to FastAPI on :8000.
 */

// ---------------------------------------------------------------------------
// Response types (mirror the Pydantic schemas in src/muttmetrics/api/schemas)
// ---------------------------------------------------------------------------

export type Species = 'dog' | 'cat'

/** The four facts the estimate leans on most (pet_vocab.BASICS). */
export type Basic = 'breed' | 'size' | 'coat' | 'handling'

export type PetSearchItem = {
  pet_id: number
  name: string
  species: Species
  owner_id: number
  owner_name: string
  last_visit_date: string | null
  /** Same photo as the profile's avatar; fetch it with `?size=thumb` in a list. */
  avatar_photo_id: number | null
  /** Which basics nobody has filled in yet ([] when all four are known). */
  basics_missing: Basic[]
  /** The note left after the last groom, if there is one. */
  next_time_note: string | null
}

export type ServiceListItem = {
  service_id: number
  slug: string | null
  species: string | null
  name_en: string | null
  name_de: string | null
  base_minutes: number | null
  price_base: number | null
}

/** Technique / add-on catalog row (#192). */
export type AddOnListItem = {
  add_on_id: number
  slug: string
  name_en: string | null
  name_de: string | null
  pricing: string
  price_base: number | null
}

/** Add-on nested on a visit / dog recent visit (#192). */
export type AddOnSummary = {
  add_on_id: number
  slug: string
  name_en: string | null
  name_de: string | null
  pricing: string
}

export type BreedListItem = {
  breed_id: number
  species: Species
  /** Shown on screen */
  name_en: string | null
  /** Searchable only ("Schäferhund" finds German Shepherd) */
  name_de: string | null
  /** catalog = shipped with typical minutes; salon = added in the shop */
  source: 'catalog' | 'salon'
}

export type VisitSummary = {
  visit_id: number
  visit_date: string
  actual_minutes: number
  condition_score: number | null
  status: string | null
  add_ons: AddOnSummary[]
  next_time_note: string | null
}

/** The note to self left after a pet's last groom; gone once a newer groom is saved. */
export type NextTime = {
  visit_id: number
  visit_date: string
  note: string
}

export type PetProfile = {
  pet_id: number
  owner_id: number
  name: string
  species: Species
  breed_id: number | null
  breed_secondary_id: number | null
  sex: string | null
  date_of_birth: string | null
  weight_kg: string | number | null
  /** s | m | l | xl; from the weight when weighed, else picked by eye */
  size_band: string | null
  size_source: 'weight' | 'eye' | null
  /** One code per species: petVocab.ts COAT_TYPES */
  coat_type: string | null
  /** 1 thin, 2 normal, 3 thick */
  coat_thickness: number | null
  usual_cut: string | null
  /** 1 easy .. 5 very difficult */
  handling_score: number | null
  muzzle_required: boolean | null
  two_person_job: boolean | null
  temperament_notes: string | null
  senior_flag: boolean | null
  health_notes: string | null
  visit_count: number | null
  last_visit_date: string | null
  avatar_photo_id: number | null
  owner: {
    owner_id: number
    name: string
    phone: string | null
    email: string | null
  }
  next_time: NextTime | null
  recent_visits: VisitSummary[]
}

export type OwnerPetItem = {
  pet_id: number
  name: string
  species: Species
}

export type OwnerProfile = {
  owner_id: number
  name: string
  phone: string | null
  email: string | null
  locale: string
  address_area: string | null
  preferred_channel: string | null
  client_since: string | null
  notes: string | null
  visit_count: number | null
  lifetime_value: number | null
  pets: OwnerPetItem[]
}

export type CreatedOwner = {
  owner_id: number
  name: string
  phone?: string | null
  email?: string | null
}
export type CreatedPet = { pet_id: number; name: string; species: Species }
export type CreatedVisit = {
  visit_id: number
  /** What the groom put in the books as income (price + tip), null if nothing. */
  income_in_books?: number | null
  paid_with?: 'cash' | 'card' | null
}

/** One hit from GET /owners?q= (#191). */
export type OwnerSearchItem = {
  owner_id: number
  name: string
  phone: string | null
  pet_count: number
}

export type OwnerConflictCandidate = {
  owner_id: number
  name: string
  phone: string | null
}

/** POST /owners returned 409 — name exists; pick or add a phone (#187). */
export class OwnerNameConflictError extends Error {
  readonly candidates: OwnerConflictCandidate[]

  constructor(message: string, candidates: OwnerConflictCandidate[]) {
    super(message)
    this.name = 'OwnerNameConflictError'
    this.candidates = candidates
  }
}

export type UpsertOwnerResult = {
  owner: CreatedOwner
  /** true = HTTP 201 (new row); false = HTTP 200 (reused by name+phone). */
  created: boolean
}

/** Full visit row after create/get/patch (#193). */
export type VisitDetail = {
  visit_id: number
  pet_id: number
  owner_id: number
  visit_date: string
  actual_minutes: number
  condition_score: number | null
  booked_service_id: number | null
  actual_service_id: number | null
  add_ons: AddOnSummary[]
  what_surprised_me: string | null
  next_time_note: string | null
  quoted_price: number | null
  final_price: number | null
  tip: number | null
  shaved_down: boolean | null
  status: 'completed' | 'cancelled' | 'no_show' | null
  days_since_last: number | null
  predicted_min_p50: number | null
  predicted_min_p90: number | null
  paid_with?: 'cash' | 'card' | null
  income_in_books?: number | null
}

// --- metrics (#156 / #170 / #178) ---

/** A rate or average: `value` is null when n < MIN_N (decided in SQL). */
export type MetricValue = {
  value: number | null
  reason: string | null
}

/** Headline totals for one inclusive range (#187; was WeekSummary). */
export type PeriodSummary = {
  visit_count: number
  groomed_minutes: number
  revenue_ex_tip: number
  revenue_inc_tip: number
  eur_per_hour_n: number
  eur_per_hour_ex_tip: MetricValue
  eur_per_hour_inc_tip: MetricValue
}

export type EurPerHourCell = {
  /** null on the shave-down row (every shaved visit, whatever the condition) */
  condition_score: number | null
  shaved_down: boolean
  n: number
  groomed_minutes: number | null
  hours: number | null
  revenue_ex_tip: number | null
  revenue_inc_tip: number | null
  eur_per_hour_ex_tip: MetricValue
  eur_per_hour_inc_tip: MetricValue
}

export type OverrunOut = {
  n: number
  avg_minutes: MetricValue
}

export type P90MissOut = {
  n: number
  miss_count: number
  rate: MetricValue
}

/** Where grooms with an estimate landed (metric_estimate_bands, 2026-11-14). */
export type EstimateBands = {
  n: number
  within_p50: number
  within_p90: number
  past_p90: number
  /** n >= MIN_N: proportions mean something */
  enough: boolean
}

export type UtilizationDay = {
  visit_date: string
  n: number
  planned_p50: number
  planned_p90: number
  actual_minutes: number
  missing_prediction: number
  over_buffer: boolean
}

/** One ISO week from metric_utilization_weeks (#178), clipped to the period. */
export type UtilizationWeek = {
  week_start: string
  range_start: string
  range_end: string
  day_count: number
  n: number
  planned_p90: number
  actual_minutes: number
  missing_prediction: number
  over_buffer_days: number
}

export type MetricsPeriodBlock = {
  period: 'week' | 'month' | 'custom'
  /** Inclusive range bounds (#187; was week_start / week_end). */
  start: string
  end: string
  buffer_minutes: number
  min_n: number
  summary: PeriodSummary
  eur_per_hour: EurPerHourCell[]
  overrun: OverrunOut
  p90_miss: P90MissOut
  estimate_bands: EstimateBands
  utilization: UtilizationDay[]
  utilization_weeks: UtilizationWeek[]
}

export type MetricsPeriodOut = MetricsPeriodBlock & {
  /** Present on /metrics/week only (thin wrapper). */
  previous_week?: MetricsPeriodBlock | null
  /** Present on /metrics/period (what the SPA uses). */
  previous_period?: MetricsPeriodBlock | null
  /** True while the range is running: previous is clipped to the same elapsed days. */
  previous_is_partial?: boolean
  /** The last `recent_days` up to the range end (or today): coat €/hour, estimates. */
  recent_days?: number | null
  recent?: MetricsPeriodBlock | null
  /** Totals since the first completed visit; null before any. */
  all_time?: AllTimeOut | null
  /** The month the range has reached, against its rent; null when no rent is set. */
  rent?: RentMonth | null
  /** The VAT inside prices (Money settings): Home shows amounts without it. */
  income_vat_rate?: number
}

export type AllTimeOut = {
  first_visit_date: string
  through: string
  summary: PeriodSummary
  /** With rent set (#229): first month with rent, rent through this month, take-home minus it. */
  rent_since?: string | null
  rent_paid?: number | null
  after_rent?: number | null
  /** The same, revenue without VAT (#269). */
  after_rent_net?: number | null
}

/** One month against its rent (#229). Rent is due on the 1st. */
export type RentMonth = {
  month_start: string
  rent: number
  /** The whole month's price + tip. */
  take_home: number
  /** First day the take-home reached the rent; null while it hasn't. */
  covered_on: string | null
  /** The same without the VAT inside prices (what Home shows, #269). */
  take_home_net?: number | null
  covered_on_net?: string | null
}

// ---------------------------------------------------------------------------
// Plumbing
// ---------------------------------------------------------------------------

function jsonHeaders(): HeadersInit {
  // Auth is added by the Vite /api proxy from server-side API_KEY (#194).
  // Never send X-API-Key from the browser — it would bake into dist/.
  return { 'Content-Type': 'application/json' }
}

/**
 * Parse a response, or throw an Error whose message is safe to show.
 * 5xx → "Server error (500)"; 4xx → the API's `detail` text when it has one.
 */
export async function readJson(res: Response): Promise<unknown> {
  const text = await res.text()
  let data: unknown = null
  if (text !== '') {
    try {
      data = JSON.parse(text)
    } catch {
      data = text // plain-text body (e.g. "Internal Server Error")
    }
  }

  if (!res.ok) {
    let message: string
    if (res.status >= 500) {
      message = `Server error (${res.status})`
    } else if (typeof data === 'object' && data !== null && 'detail' in data) {
      const detail = (data as { detail: unknown }).detail
      message =
        typeof detail === 'string'
          ? detail
          : `Request failed (${res.status}): ${JSON.stringify(detail)}`
    } else if (typeof data === 'string' && data !== '') {
      message = `Request failed (${res.status}): ${data}`
    } else {
      message = `Request failed (${res.status})`
    }
    throw new Error(message)
  }

  return data
}

/**
 * Any caught error → one line for the status bar. `fetch` throws a TypeError
 * when the request never got an answer (offline, server down).
 */
export function errorMessage(error: unknown): string {
  if (error instanceof TypeError) {
    return "Can't reach server — check your connection"
  }
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`/api${path}`, { method: 'GET', headers: jsonHeaders() })
  return (await readJson(res)) as T
}

async function sendJson<T>(method: 'POST' | 'PATCH' | 'PUT', path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: jsonHeaders(),
    body: JSON.stringify(body),
  })
  return (await readJson(res)) as T
}

async function sendDelete(path: string): Promise<void> {
  const res = await fetch(`/api${path}`, {
    method: 'DELETE',
    headers: jsonHeaders(),
  })
  await readJson(res)
}

async function uploadFile<T>(path: string, form: FormData): Promise<T> {
  // No Content-Type: the browser must set multipart boundary itself.
  // No X-API-Key: the Vite proxy injects it (#194).
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    body: form,
  })
  return (await readJson(res)) as T
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

export function searchPets(q: string): Promise<PetSearchItem[]> {
  const params = new URLSearchParams()
  if (q.trim() !== '') {
    params.set('q', q.trim())
  }
  const qs = params.toString()
  return getJson(qs ? `/pets?${qs}` : '/pets')
}

/** Browse/search owners for capture "Already a client?" (#191). */
export function searchOwners(q: string): Promise<OwnerSearchItem[]> {
  const params = new URLSearchParams()
  if (q.trim() !== '') {
    params.set('q', q.trim())
  }
  const qs = params.toString()
  return getJson(qs ? `/owners?${qs}` : '/owners')
}

export function listServices(species?: Species): Promise<ServiceListItem[]> {
  const params = new URLSearchParams()
  if (species) params.set('species', species)
  const qs = params.toString()
  return getJson(qs ? `/services?${qs}` : '/services')
}

export function listAddOns(): Promise<AddOnListItem[]> {
  return getJson('/add-ons')
}

export function listBreeds(species?: Species): Promise<BreedListItem[]> {
  const params = new URLSearchParams()
  if (species) params.set('species', species)
  const qs = params.toString()
  return getJson(qs ? `/breeds?${qs}` : '/breeds')
}

/**
 * Add a breed the catalog doesn't have. If one with that name already exists
 * (any capitals, or its German name), you get that one back instead of a twin.
 */
export async function createBreed(species: Species, nameEn: string): Promise<BreedListItem> {
  const res = await fetch('/api/breeds', {
    method: 'POST',
    headers: jsonHeaders(),
    body: JSON.stringify({ species, name_en: nameEn }),
  })
  if (res.status === 409) {
    const data = (await res.json()) as { detail: { breed: BreedListItem } }
    return data.detail.breed
  }
  return (await readJson(res)) as BreedListItem
}

export function fetchPetProfile(petId: number): Promise<PetProfile> {
  return getJson(`/pets/${petId}`)
}

export function patchPet(petId: number, body: Record<string, unknown>): Promise<PetProfile> {
  return sendJson('PATCH', `/pets/${petId}`, body)
}

export function fetchOwnerProfile(ownerId: number): Promise<OwnerProfile> {
  return getJson(`/owners/${ownerId}`)
}

export function patchOwner(
  ownerId: number,
  body: Record<string, unknown>,
): Promise<OwnerProfile> {
  return sendJson('PATCH', `/owners/${ownerId}`, body)
}

/**
 * Create an owner, or reuse when name+phone clearly match (#187).
 *
 * 409 with candidates → throws OwnerNameConflictError (SPA must pick / add phone).
 * 201 → created: true; 200 → created: false (same person via phone).
 */
export async function createOwner(
  name: string,
  phone?: string | null,
): Promise<UpsertOwnerResult> {
  const body: Record<string, unknown> = { name }
  const trimmedPhone = phone?.trim()
  if (trimmedPhone) {
    body.phone = trimmedPhone
  }

  const res = await fetch('/api/owners', {
    method: 'POST',
    headers: jsonHeaders(),
    body: JSON.stringify(body),
  })

  if (res.status === 409) {
    const text = await res.text()
    let message = 'An owner with this name already exists.'
    let candidates: OwnerConflictCandidate[] = []
    try {
      const parsed = JSON.parse(text) as {
        detail?: {
          message?: string
          candidates?: OwnerConflictCandidate[]
        }
      }
      if (typeof parsed.detail?.message === 'string') {
        message = parsed.detail.message
      }
      if (Array.isArray(parsed.detail?.candidates)) {
        candidates = parsed.detail.candidates
      }
    } catch {
      /* plain body */
    }
    throw new OwnerNameConflictError(message, candidates)
  }

  const data = (await readJson(res)) as CreatedOwner
  return { owner: data, created: res.status === 201 }
}

/** Create-or-get by (owner_id, name, species) (#21 / #190). */
export function createPet(
  ownerId: number,
  name: string,
  species: Species = 'dog',
): Promise<CreatedPet> {
  return sendJson('POST', '/pets', { owner_id: ownerId, name, species })
}

export function createVisit(body: Record<string, unknown>): Promise<CreatedVisit> {
  return sendJson('POST', '/visits', body)
}

export function fetchVisit(visitId: number): Promise<VisitDetail> {
  return getJson(`/visits/${visitId}`)
}

export function patchVisit(
  visitId: number,
  body: Record<string, unknown>,
): Promise<VisitDetail> {
  return sendJson('PATCH', `/visits/${visitId}`, body)
}

export function deleteVisit(visitId: number): Promise<void> {
  return sendDelete(`/visits/${visitId}`)
}

export async function uploadVisitPhoto(
  visitId: number,
  file: File,
  kind: 'intake' | 'after',
): Promise<void> {
  const form = new FormData()
  form.append('file', file)
  form.append('kind', kind)
  await uploadFile(`/visits/${visitId}/photos`, form)
}

export function uploadPetProfilePhoto(
  petId: number,
  file: File,
): Promise<{ photo_id: number }> {
  const form = new FormData()
  form.append('file', file)
  return uploadFile(`/pets/${petId}/photos`, form)
}

/** Prefer ``fetchMetricsPeriod`` — SPA uses /period for week and month (#187). */
export function fetchMetricsWeek(
  start: string,
  bufferMinutes: number,
): Promise<MetricsPeriodOut> {
  const params = new URLSearchParams({ start, buffer_minutes: String(bufferMinutes) })
  return getJson(`/metrics/week?${params}`)
}

export function fetchMetricsPeriod(
  start: string,
  end: string,
  bufferMinutes: number,
): Promise<MetricsPeriodOut> {
  const params = new URLSearchParams({
    start,
    end,
    buffer_minutes: String(bufferMinutes),
  })
  return getJson(`/metrics/period?${params}`)
}

// ---------------------------------------------------------------------------
// Money (#268): expenses, owner money, corrections, documents (receipts)
// ---------------------------------------------------------------------------

export type MoneyAccount = 'cash' | 'bank' | 'owner'
export type VatRate = 0 | 7 | 19
export type NoReceiptReason = 'not_given' | 'lost' | 'later' | 'self_made'

export type LedgerCategory = {
  category_id: number
  slug: string
  name_en: string
  name_de: string
  default_vat_rate: number
  sort_order: number
}

export type MoneySetup = {
  starts_on: string
  bank_enabled: boolean
  today: string
  categories: LedgerCategory[]
  /** VAT inside groom prices and tips. */
  income_vat_rate: VatRate
  /** Whether the cash box's starting amount (or a first count) exists. */
  opening_set: boolean
  last_count: CashCount | null
}

export type CashCount = {
  count_id: number
  counted_on: string
  counted: string
  expected: string
  difference: string
  note: string | null
}

export type CashExplain = 'owner_draw' | 'owner_contribution' | 'difference'

export type FileRef = { file_id: number; content_type: string }

/** The paper behind an entry: our filing number (B-2026-0001) and its files. */
export type DocumentRef = {
  document_id: number
  number: string | null
  kind: string
  /** The number printed by the shop, if it was kept. */
  external_number: string | null
  files: FileRef[]
}

/** Amounts come as strings ("11.90") so no cent is lost on the way. */
export type LedgerEntry = {
  entry_id: number
  group_key: string
  happened_on: string
  entered_at: string
  account: MoneyAccount
  direction: 'in' | 'out'
  kind: string
  gross: string
  vat_rate: string | null
  vat_amount: string
  net: string
  category_id: number | null
  category_name: string | null
  counterparty: string | null
  /** Full name and address of who was paid (self-made receipts). */
  counterparty_address: string | null
  /** "What was it for?" */
  note: string | null
  no_receipt_reason: NoReceiptReason | null
  reverses_id: number | null
  reason: string | null
  reversed_by: number | null
  external_ref: string | null
  document: DocumentRef | null
  /** Income from a groom: its visit and a label like "Rex · Full groom". */
  visit_id: number | null
  visit_label: string | null
}

export type MonthTotals = {
  income_gross: string
  income_vat: string
  income_net: string
  expenses_gross: string
  expenses_vat: string
  expenses_net: string
  /** Income minus expenses, both without VAT. */
  profit: string
  /** VAT on grooms minus VAT on receipts; negative means money back. */
  vat_to_pay: string
  /** What the books say is in the cash box at the end of the month (or today). */
  cash_box: string
  grooms: number
  /** Expenses saved as "I'll add it later" whose receipt isn't attached yet. */
  receipts_to_follow: number
  /** Owner money this month: put in (incl. costs paid from own money) / taken out. */
  owner_in: string
  owner_out: string
}

export type MoneyEntries = {
  month: string
  start: string
  end: string
  totals: MonthTotals
  entries: LedgerEntry[]
  /** Older groups left to load (with a limit). */
  has_more: boolean
}

export type MoneySaved = {
  group_key: string
  entries: LedgerEntry[]
  /** Our filing number, to write on the paper. */
  document_number: string | null
}

export type Counterparty = {
  name: string
  category_id: number | null
  vat_rate: string | null
  last_used: string
}

export type ExpenseLine = { gross: string; vat_rate: VatRate; vat_amount?: string }

export type ExpenseBody = {
  happened_on: string
  paid_with: MoneyAccount
  category_id: number
  counterparty: string
  counterparty_address?: string | null
  note?: string | null
  lines: ExpenseLine[]
  no_receipt_reason?: NoReceiptReason | null
  existing_document_id?: number | null
  external_number?: string | null
}

export function fetchMoneySetup(): Promise<MoneySetup> {
  return getJson('/money/setup')
}

/** A range's entries (start/end inclusive); `limit` counts groups, newest first. */
export function fetchMoneyEntries(
  range: { start: string; end: string },
  filters: {
    kind?: MoneyKind | null
    categoryId?: number | null
    q?: string
    toFollow?: boolean
  } = {},
  limit: number | null = null,
): Promise<MoneyEntries> {
  const params = new URLSearchParams({ start: range.start, end: range.end })
  if (filters.kind) params.set('kind', filters.kind)
  if (filters.categoryId != null) params.set('category_id', String(filters.categoryId))
  if (filters.q) params.set('q', filters.q)
  if (filters.toFollow) params.set('to_follow', 'true')
  if (limit !== null) params.set('limit', String(limit))
  return getJson(`/money/entries?${params}`)
}

export type MoneyKind = 'income' | 'expense' | 'owner' | 'cash'

/** Any range's money (Home): the same figures as Money's month. */
export type PeriodMoney = {
  start: string
  end: string
  /** Nothing before this is in the books. */
  books_start: string
  income_vat_rate: VatRate
  totals: MonthTotals
}

/** start/end inclusive; both left out: from the books' start to today. */
export function fetchMoneySummary(start?: string, end?: string): Promise<PeriodMoney> {
  const params = new URLSearchParams()
  if (start) params.set('start', start)
  if (end) params.set('end', end)
  const query = params.toString()
  return getJson(`/money/summary${query ? `?${query}` : ''}`)
}

export function saveMoneySettings(incomeVatRate: VatRate): Promise<MoneySetup> {
  return sendJson('PUT', '/money/settings', { income_vat_rate: incomeVatRate })
}

export function saveOpeningCash(amount: string): Promise<MoneySaved> {
  return sendJson('POST', '/money/opening', { amount })
}

export function fetchCashExpected(on: string): Promise<CashCount> {
  return getJson(`/money/cash-expected?on=${on}`)
}

export function countCash(body: {
  counted_on: string
  counted: string
  explain?: CashExplain | null
  note?: string | null
}): Promise<CashCount> {
  return sendJson('POST', '/money/cash-count', body)
}

export function fetchCounterparties(): Promise<Counterparty[]> {
  return getJson('/money/counterparties')
}

export function saveExpense(body: ExpenseBody, receipt: File | null): Promise<MoneySaved> {
  const form = new FormData()
  form.append('data', JSON.stringify(body))
  if (receipt !== null) form.append('receipt', receipt)
  return uploadFile('/money/expenses', form)
}

export function saveOwnerMoney(body: {
  happened_on: string
  direction: 'in' | 'out'
  account: 'cash' | 'bank'
  amount: string
  note?: string | null
}): Promise<MoneySaved> {
  return sendJson('POST', '/money/owner', body)
}

export function reverseEntry(entryId: number, reason: string): Promise<MoneySaved> {
  return sendJson('POST', `/money/entries/${entryId}/reverse`, { reason })
}

export function attachReceipt(entryId: number, receipt: File): Promise<MoneySaved> {
  const form = new FormData()
  form.append('receipt', receipt)
  return uploadFile(`/money/entries/${entryId}/receipt`, form)
}

/** Plain <img>/<a> work: the /api proxy adds the key (#194). */
export function fileUrl(fileId: number, thumb = false): string {
  return `/api/money/files/${fileId}${thumb ? '?size=thumb' : ''}`
}

// --- the calendar (ADR-005) ---

export type BookingStatus = 'booked' | 'cancelled' | 'no_show'

export type BookingPet = {
  pet_id: number
  name: string
  species: Species
  service_id: number | null
  service_name: string | null
  /** "10:30": this pet's own start, after the ones before it */
  start_time: string
  minutes: number
  suggested_minutes: number | null
  /** The groom it became; set = done */
  visit_id: number | null
  next_time_note: string | null
}

/** One owner coming in at one time, with one or more pets back to back. */
export type Booking = {
  booking_id: number
  owner_id: number
  owner_name: string
  owner_phone: string | null
  day: string
  start_time: string
  /** All pets together */
  minutes: number
  /** Not at the salon; `place` says where, if he wrote it down */
  away: boolean
  place: string | null
  status: BookingStatus
  pets: BookingPet[]
}

export type BookingBody = {
  owner_id: number
  day: string
  start_time: string
  away: boolean
  place: string | null
  pets: {
    pet_id: number
    service_id: number | null
    minutes: number
    suggested_minutes: number | null
  }[]
}

/** What to fill in for a pet, and what the minutes are based on. */
export type BookingSuggestion = {
  service_id: number | null
  minutes: number | null
  basis: 'history' | 'breed' | 'service' | null
  visits: number
}

export function fetchBookings(start: string, end: string): Promise<Booking[]> {
  return getJson(`/bookings?${new URLSearchParams({ start, end }).toString()}`)
}

export function fetchBookingPlaces(): Promise<string[]> {
  return getJson('/bookings/places')
}

export function fetchBookingSuggestion(
  petId: number,
  serviceId: number | null,
): Promise<BookingSuggestion> {
  const qs = serviceId === null ? '' : `?service_id=${serviceId}`
  return getJson(`/pets/${petId}/booking-suggestion${qs}`)
}

/** A new booking, or everything about an existing one. */
export function saveBooking(body: BookingBody, bookingId: number | null): Promise<Booking> {
  return bookingId === null
    ? sendJson('POST', '/bookings', body)
    : sendJson('PUT', `/bookings/${bookingId}`, body)
}

export function setBookingStatus(bookingId: number, status: BookingStatus): Promise<Booking> {
  return sendJson('PATCH', `/bookings/${bookingId}`, { status })
}

export function deleteBooking(bookingId: number): Promise<void> {
  return sendDelete(`/bookings/${bookingId}`)
}
