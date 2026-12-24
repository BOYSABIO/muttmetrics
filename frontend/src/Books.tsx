import { Fragment, useCallback, useEffect, useState } from 'react'
import {
  attachReceipt,
  errorMessage,
  fetchCounterparties,
  fetchMoneyEntries,
  fetchMoneySetup,
  fileUrl,
  reverseEntry,
  saveOwnerMoney,
  type Counterparty,
  type MoneyEntries,
  type MoneyKind,
  type MoneySaved,
  type MoneySetup,
  type VatRate,
} from './api'
import './books.css'
import {
  NO_RECEIPT_LABEL,
  PAID_WITH_LABEL,
  amountOf,
  dayLabel,
  daysLate,
  euroCents,
  groupEntries,
  receiptTag,
  type EntryGroup,
} from './booksModel'
import { CashCountForm, MoneySettingsForm } from './CashBox'
import { formatShortDate } from './dates'
import { ExpenseForm, type Correcting, type ExpensePrefill } from './ExpenseForm'
import { withTransition } from './motion'
import { PixelDog } from './PixelDogs'
import { play } from './sound'
import { PeriodHeader } from './PeriodPicker'
import { AmountInput, DateLine, FormActions, Segmented } from './MoneyForm'
import { MoneySavedPopup, type MoneyDone } from './MoneySaved'
import { ListSkeleton, Toast } from './ui'
import { usePeriod } from './usePeriod'
import { VisitEditView } from './VisitEditView'

type View =
  | { name: 'list' }
  | { name: 'expense'; prefill: ExpensePrefill | null; correcting: Correcting | null }
  | { name: 'owner' }
  | { name: 'count' }
  | { name: 'settings' }
  | { name: 'visit'; visitId: number; petName: string }

/** Opened from the ＋ menu elsewhere in the app: a new `key` opens it again. */
export type BooksIntent = { name: 'expense' | 'owner' | 'count'; key: number }

type Filters = { kind: MoneyKind | null; categoryId: number | null; q: string; toFollow: boolean }

const NO_FILTERS: Filters = { kind: null, categoryId: null, q: '', toFollow: false }

const KINDS: { value: MoneyKind; label: string }[] = [
  { value: 'income', label: 'Revenue' },
  { value: 'expense', label: 'Expenses' },
  { value: 'owner', label: 'Owner money' },
  { value: 'cash', label: 'Cash box' },
]

/** In the same list: expenses whose paper still has to be found. */
const TO_FOLLOW = 'to_follow'

/** "All" lists this many groups at a time; "Show more" adds as many again. */
const PAGE = 100

/** A computer-sized window: side column + table, forms in a panel. A phone: one column. */
const WIDE_QUERY = '(min-width: 900px)'

function useWide(): boolean {
  const [wide, setWide] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia(WIDE_QUERY).matches,
  )
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(WIDE_QUERY)
    const onChange = (): void => setWide(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return wide
}

/** The Money tab (#268, #269): all the money in and out, never edited, only corrected. */
export function Books({ intent = null }: { intent?: BooksIntent | null }) {
  const [setup, setSetup] = useState<MoneySetup | null>(null)
  const [counterparties, setCounterparties] = useState<Counterparty[]>([])
  // Week · Month · All, the same picker as Home; Money opens on the month.
  const period = usePeriod('muttmetrics.moneyMode', {
    earliest: setup?.starts_on ?? null,
    defaultMode: 'month',
  })
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  // How many pages of "All" are showing, for the list it was asked for.
  const [pages, setPages] = useState<{ key: string; n: number }>({ key: '', n: 1 })
  const [data, setData] = useState<MoneyEntries | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [view, setView] = useState<View>({ name: 'list' })
  const [open, setOpen] = useState<EntryGroup | null>(null)
  const [message, setMessage] = useState('')
  // What was just saved: a small card over the page (MoneySaved.tsx).
  const [done, setDone] = useState<MoneyDone | null>(null)
  // Bumped after every save, so the list reloads even when period and filters stay the same.
  const [revision, setRevision] = useState(0)
  const wide = useWide()

  // The ＋ menu asked for a form: open it once setup has loaded. Adjusting
  // state while rendering (React's pattern for "props changed"), not in an effect.
  const [handledIntent, setHandledIntent] = useState<number | null>(null)
  if (intent !== null && setup !== null && intent.key !== handledIntent) {
    setHandledIntent(intent.key)
    setOpen(null)
    setView(
      intent.name === 'expense'
        ? { name: 'expense', prefill: null, correcting: null }
        : intent.name === 'owner'
          ? { name: 'owner' }
          : { name: 'count' },
    )
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchMoneySetup(), fetchCounterparties()])
      .then(([s, c]) => {
        if (cancelled) return
        setSetup(s)
        setCounterparties(c)
      })
      .catch((err) => {
        if (!cancelled) {
          setStatus('error')
          setMessage(errorMessage(err))
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  // All: from the start of the books to today, a page of groups at a time.
  const all = period.mode === 'all'
  const rangeStart = all ? (setup?.starts_on ?? null) : period.start
  const rangeEnd = all ? (setup?.today ?? null) : period.end
  const listKey = `${period.key}|${JSON.stringify(filters)}`
  const shownPages = pages.key === listKey ? pages.n : 1
  const limit = all ? PAGE * shownPages : null

  const load = useCallback(async (): Promise<void> => {
    if (rangeStart === null || rangeEnd === null) return
    try {
      const next = await fetchMoneyEntries({ start: rangeStart, end: rangeEnd }, filters, limit)
      setData(next)
      setStatus('ready')
    } catch (err) {
      setStatus('error')
      setMessage(errorMessage(err))
    }
    // `revision` is only a reload signal, read here so the linter sees it used.
    void revision
  }, [rangeStart, rangeEnd, filters, limit, revision])

  useEffect(() => {
    // Typing in search waits a moment so each key isn't a request.
    const t = window.setTimeout(() => void load(), filters.q === '' ? 0 : 250)
    return () => window.clearTimeout(t)
  }, [load, filters.q])

  function show(next: View): void {
    if (wide) {
      // On a computer the list stays put; forms open in the panel beside it.
      setOpen(null)
      setView(next)
      return
    }
    withTransition(() => {
      setOpen(null)
      setView(next)
    }, next.name === 'list' ? 'back' : 'forward')
    window.scrollTo({ top: 0 })
  }

  function finish(summary: MoneyDone, happened?: string): void {
    play('saved')
    // Show the week or month it landed in.
    if (happened) period.show(happened)
    setFilters(NO_FILTERS)
    setRevision((r) => r + 1)
    setOpen(null)
    setView({ name: 'list' })
    setDone(summary)
  }

  async function afterSave(saved: MoneySaved): Promise<void> {
    setCounterparties(await fetchCounterparties().catch(() => counterparties))
    finish(savedSummary(saved), saved.entries[0]?.happened_on)
  }

  if (setup === null) {
    return (
      <section className="books" aria-label="Money">
        <Toast message={message} onClear={() => setMessage('')} />
        {status === 'error' ? (
          <p className="empty-state">Money couldn&rsquo;t load. {message}</p>
        ) : (
          <ListSkeleton rows={5} label="Loading money…" />
        )}
      </section>
    )
  }

  const toList = (): void => show({ name: 'list' })
  const panel =
    view.name === 'expense' ? (
      <ExpenseForm
        setup={setup}
        counterparties={counterparties}
        prefill={view.prefill}
        correcting={view.correcting}
        onSaved={(saved) => void afterSave(saved)}
        onCancel={toList}
      />
    ) : view.name === 'owner' ? (
      <OwnerMoneyForm setup={setup} onSaved={(saved) => void afterSave(saved)} onCancel={toList} />
    ) : view.name === 'count' ? (
      <CashCountForm
        setup={setup}
        onSaved={(summary) => {
          void fetchMoneySetup().then(setSetup)
          finish(summary)
        }}
        onCancel={toList}
      />
    ) : view.name === 'settings' ? (
      <MoneySettingsForm
        setup={setup}
        onSaved={(next) => {
          setSetup(next)
          setMessage('Saved the settings')
          toList()
        }}
        onCancel={toList}
      />
    ) : view.name === 'visit' ? (
      <VisitEditView
        visitId={view.visitId}
        petName={view.petName}
        onBack={toList}
        onDone={(text) => {
          setMessage(`${text}. The books follow the visit.`)
          setRevision((r) => r + 1)
          toList()
        }}
      />
    ) : null

  // Editing a visit is a whole page; on a phone it replaces the list.
  if (panel !== null && !wide && view.name === 'visit') {
    return (
      <section className="books" aria-label="Money">
        {panel}
      </section>
    )
  }

  const thisYear = Number(setup.today.slice(0, 4))
  const groups = data ? groupEntries(data.entries) : []
  const filtered =
    filters.kind !== null || filters.categoryId !== null || filters.q !== '' || filters.toFollow
  const totals = data?.totals ?? null
  // A box can't hold less than nothing: something wasn't written down.
  const belowZero = totals !== null && Number(totals.cash_box) < 0
  const countAge = belowZero ? { text: 'count the cash', due: true } : sinceCount(setup)
  const vat = totals ? Number(totals.vat_to_pay) : 0
  const kindSelect = (
    <>
      <label className="visually-hidden" htmlFor="books_kind">
        Show
      </label>
      <select
        id="books_kind"
        className="books-kind-select"
        value={filters.toFollow ? TO_FOLLOW : (filters.kind ?? '')}
        onChange={(e) => {
          const picked = e.target.value
          setFilters({
            q: filters.q,
            kind: picked === '' || picked === TO_FOLLOW ? null : (picked as MoneyKind),
            categoryId: null,
            toFollow: picked === TO_FOLLOW,
          })
        }}
      >
        <option value="">Everything</option>
        {KINDS.map((k) => (
          <option key={k.value} value={k.value}>
            {k.label}
          </option>
        ))}
        <option value={TO_FOLLOW}>Receipt to follow</option>
      </select>
    </>
  )
  const emptyText = all
    ? 'Nothing logged yet'
    : /^(This|Last) /.test(period.title)
      ? `Nothing logged ${period.title.toLowerCase()}`
      : `Nothing logged in ${period.range}`
  // While a panel is open, the page behind it can't be tabbed into or read out.
  const behind = panel !== null || open !== null

  return (
    <section className="books" aria-label="Money">
      <Toast message={message} onClear={() => setMessage('')} />

      <div className="books-page" inert={behind}>
        <PeriodHeader
          title="Money"
          meta={all ? 'Since the books started' : period.title}
          period={period}
          allLabel={`Since ${formatShortDate(setup.starts_on)}`}
        />

        {/* What came in and went out in this period, then where things stand:
            the cash in the box and the VAT that isn't his to spend. */}
        <dl className="books-strip" aria-label={`${period.title} at a glance`}>
          <div className="books-fig books-fig-in">
            <dt>Revenue</dt>
            <dd>{totals ? euroCents(Number(totals.income_net)) : '…'}</dd>
          </div>
          <div className="books-fig">
            <dt>Expenses</dt>
            <dd>{totals ? euroCents(Number(totals.expenses_net)) : '…'}</dd>
          </div>
          <div
            className={`books-fig books-fig-profit${totals && Number(totals.profit) < 0 ? ' is-loss' : ''}`}
          >
            <dt>Profit</dt>
            <dd>
              {totals
                ? `${Number(totals.profit) < 0 ? '−' : ''}${euroCents(Math.abs(Number(totals.profit)))}`
                : '…'}
            </dd>
          </div>
          <div className="books-fig books-fig-state books-fig-cash">
            <dt>Cash box</dt>
            <dd>{totals ? euroCents(Number(totals.cash_box)) : '…'}</dd>
            <dd className={`books-fig-sub${countAge.due ? ' is-due' : ''}`}>{countAge.text}</dd>
          </div>
          <div className="books-fig books-fig-state">
            <dt>{vat < 0 ? 'VAT back' : 'VAT to pay'}</dt>
            <dd>{totals ? euroCents(Math.abs(vat)) : '…'}</dd>
            <dd className="books-fig-sub">not in the totals</dd>
          </div>
        </dl>
        {/* One row: search, wide, and what to show beside it. Categories only
            exist for expenses, so they appear with them. */}
        <div className="books-filters" role="search">
          <label className="visually-hidden" htmlFor="books_q">
            Search shop, what for, or receipt number
          </label>
          <input
            id="books_q"
            type="search"
            placeholder={wide ? 'Search shop, what for, or B-2026-…' : 'Search'}
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          />
          {kindSelect}
          {filters.kind === 'expense' && (
            <>
              <label className="visually-hidden" htmlFor="books_category">
                Filter by category
              </label>
              <select
                id="books_category"
                className="books-category-select"
                value={filters.categoryId ?? ''}
                onChange={(e) =>
                  setFilters({
                    ...filters,
                    categoryId: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
              >
                <option value="">Category</option>
                {setup.categories.map((c) => (
                  <option key={c.category_id} value={c.category_id}>
                    {c.name_en}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        {status === 'loading' && data === null ? (
          <ListSkeleton rows={4} label="Loading money…" />
        ) : groups.length === 0 ? (
          <div className="books-empty">
            <PixelDog who="guard" className="books-empty-dog" />
            <p className="books-empty-title">
              {filtered ? 'Nothing matches' : emptyText}
            </p>
            {filtered ? (
              <button type="button" className="linkish" onClick={() => setFilters(NO_FILTERS)}>
                Clear the search
              </button>
            ) : (
              <p className="step-meta">Expenses you add show up here, newest first.</p>
            )}
          </div>
        ) : (
          <div className="books-table">
            {wide && (
              <div className="books-table-head" aria-hidden>
                <span>Shop / what for</span>
                <span>Category</span>
                <span>Receipt</span>
                <span className="books-num">Amount</span>
              </div>
            )}
            <ul className="books-list">
              {groups.map((g, i) => (
                <Fragment key={g.key}>
                  {/* The day, once, over its entries: the amounts get the width. */}
                  {(i === 0 || groups[i - 1].happenedOn !== g.happenedOn) && (
                    <li className="books-day">
                      {g.happenedOn === setup.today ? 'Today' : dayLabel(g.happenedOn, thisYear)}
                    </li>
                  )}
                  <li>
                    <EntryRow
                      group={g}
                      wide={wide}
                      selected={open?.key === g.key}
                      onOpen={() => setOpen(g)}
                    />
                  </li>
                </Fragment>
              ))}
            </ul>
            {data?.has_more && (
              <button
                type="button"
                className="books-more"
                onClick={() => setPages({ key: listKey, n: shownPages + 1 })}
              >
                Show older entries
              </button>
            )}
          </div>
        )}

        <p className="books-settings-line">
          VAT in groom prices: {setup.income_vat_rate}% ·{' '}
          <button type="button" className="linkish" onClick={() => show({ name: 'settings' })}>
            Money settings
          </button>
        </p>
      </div>

      {/* Forms: a dialog the size of the form (a sheet from the bottom on a
          phone). A tap outside doesn't close it: half-typed money stays. */}
      {panel !== null && (
        <div className="books-sheet-backdrop books-dialog-backdrop">
          <div
            className={`books-sheet books-dialog books-dialog-${view.name}`}
            role="dialog"
            aria-modal="true"
            aria-label={
              view.name === 'owner'
                ? 'Owner money'
                : view.name === 'count'
                  ? 'Count the cash'
                  : view.name === 'settings'
                    ? 'Money settings'
                    : view.name === 'visit'
                      ? 'Visit'
                      : 'Expense'
            }
            onClick={(e) => e.stopPropagation()}
          >
            {panel}
          </div>
        </div>
      )}

      {done && (
        <MoneySavedPopup
          done={done}
          onClose={() => setDone(null)}
          onAnother={() => {
            setDone(null)
            show({ name: 'expense', prefill: null, correcting: null })
          }}
        />
      )}

      {open && (
        <EntrySheet
          group={open}
          thisYear={thisYear}
          onClose={() => setOpen(null)}
          onCorrect={(g) =>
            show({
              name: 'expense',
              prefill: prefillFrom(g, true),
              correcting: { entryId: g.main[0].entry_id, summary: `${g.title} ${euroCents(g.amount)}` },
            })
          }
          onLogAgain={(g) =>
            show({ name: 'expense', prefill: prefillFrom(g, false), correcting: null })
          }
          onOpenVisit={(visitId, petName) => show({ name: 'visit', visitId, petName })}
          onChanged={async (text) => {
            setOpen(null)
            setMessage(text)
            await load()
          }}
        />
      )}
    </section>
  )
}

/** A count older than this is worth doing again. */
const COUNT_DUE_DAYS = 7

/** "counted today", "counted 3 days ago"; due once it's been over a week. */
function sinceCount(setup: MoneySetup): { text: string; due: boolean } {
  if (setup.last_count === null) return { text: 'not counted yet', due: true }
  const day = (iso: string): number => new Date(`${iso}T00:00:00`).getTime()
  const days = Math.max(0, Math.round((day(setup.today) - day(setup.last_count.counted_on)) / 86_400_000))
  if (days > COUNT_DUE_DAYS) return { text: `not counted for ${days} days`, due: true }
  return {
    text: days === 0 ? 'counted today' : days === 1 ? 'counted yesterday' : `counted ${days} days ago`,
    due: false,
  }
}

/** One saved group. A card on a phone; a table row on a computer. */
function EntryRow({
  group: g,
  wide,
  selected,
  onOpen,
}: {
  group: EntryGroup
  wide: boolean
  selected: boolean
  onOpen: () => void
}) {
  const late = daysLate(g)
  const missing = g.missingReceipt ? (
    <span className={`books-tag ${g.missingReceipt === 'later' ? 'books-tag-warn' : 'books-tag-quiet'}`}>
      {receiptTag(g.missingReceipt)}
    </span>
  ) : null
  const showTags = (!wide && missing !== null) || g.corrected || late > 6
  const detail = wide ? g.note : g.detail
  return (
    <button
      type="button"
      className={`books-row books-row-${g.kind}${g.corrected ? ' is-corrected' : ''}${selected ? ' is-selected' : ''}`}
      onClick={onOpen}
    >
      <span className="books-row-main">
        <span className="books-row-title">{g.title}</span>
        {detail !== '' && <span className="books-row-detail">{detail}</span>}
        {showTags && (
          <span className="books-row-tags">
            {!wide && missing}
            {g.corrected && <span className="books-tag books-tag-quiet">Corrected</span>}
            {late > 6 && <span className="books-tag books-tag-quiet">Entered {late} days later</span>}
          </span>
        )}
      </span>
      {wide && <span className="books-row-category">{g.category}</span>}
      {wide && (
        <span className="books-row-receipt">
          {g.document?.number && <span className="books-row-number">{g.document.number}</span>}
          {missing}
        </span>
      )}
      <span className="books-row-right">
        <span className={`books-row-amount books-${g.direction}`}>
          {g.direction === 'out' ? '−' : '+'}
          {euroCents(g.amount)}
        </span>
        {!wide && g.document?.number && <span className="books-row-number">{g.document.number}</span>}
      </span>
      {g.ownMoney !== null && (
        // The second half of an own-money payment: the money put in, on its own line.
        <>
          <span className="books-sub-label">
            <span aria-hidden>↳ </span>Owner contribution
            <span className="books-muted"> · paid from your own money</span>
          </span>
          {wide && <span className="books-sub-category">Owner money</span>}
          <span className={`books-sub-amount${g.corrected ? ' is-corrected' : ''}`}>
            +{euroCents(g.ownMoney)}
          </span>
        </>
      )}
    </button>
  )
}

/** A form that starts from an existing expense: a correction keeps its date and receipt. */
function prefillFrom(g: EntryGroup, correction: boolean): ExpensePrefill {
  const first = g.main[0]
  return {
    happenedOn: correction ? g.happenedOn : undefined,
    categoryId: first.category_id,
    counterparty: first.counterparty ?? '',
    counterpartyAddress: first.counterparty_address,
    paidWith: first.account,
    note: first.note ?? '',
    lines: g.main.map((e) => ({
      amount: Number(e.gross).toFixed(2),
      rate: Number(e.vat_rate ?? 0) as VatRate,
    })),
    document: correction ? g.document : null,
    noReceipt: correction && (g.document?.files.length ?? 0) === 0 ? first.no_receipt_reason : null,
  }
}

// ---------------------------------------------------------------------------

function EntrySheet({
  group,
  thisYear,
  onClose,
  onCorrect,
  onLogAgain,
  onOpenVisit,
  onChanged,
}: {
  group: EntryGroup
  thisYear: number
  onClose: () => void
  onCorrect: (g: EntryGroup) => void
  onLogAgain: (g: EntryGroup) => void
  onOpenVisit: (visitId: number, petName: string) => void
  onChanged: (message: string) => Promise<void>
}) {
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const isExpense = group.kind === 'expense'
  const isIncome = group.kind === 'income'
  const live = group.kind !== 'correction' && !group.corrected
  const first = group.main[0]
  const files = group.document?.files ?? []
  const number = group.document?.number ?? null

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function cancelEntry(): Promise<void> {
    if (reason.trim().length < 3) {
      setProblem('Say why it should be cancelled.')
      return
    }
    setBusy(true)
    try {
      await reverseEntry(first.entry_id, reason.trim())
      await onChanged('Cancelled — the entry stays visible, marked as corrected')
    } catch (err) {
      setProblem(errorMessage(err))
      setBusy(false)
    }
  }

  async function attach(file: File | null): Promise<void> {
    if (file === null) return
    setBusy(true)
    try {
      const saved = await attachReceipt(first.entry_id, file)
      play('saved')
      await onChanged(`Receipt added — it's ${saved.document_number} on the paper`)
    } catch (err) {
      setProblem(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="books-sheet-backdrop" onClick={onClose}>
      <section
        className="books-sheet panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="books-sheet-head">
          <div>
            <h2 id="sheet-title">{group.title}</h2>
            <p className="books-muted">{dayLabel(group.happenedOn, thisYear)}</p>
          </div>
          <p className={`books-sheet-amount books-${group.direction}`}>
            {group.direction === 'out' ? '−' : '+'}
            {euroCents(group.amount)}
          </p>
        </header>

        <dl className="books-facts">
          {isExpense && (
            <>
              {group.document?.number && (
                <div>
                  <dt>Number</dt>
                  <dd>
                    <span className="books-number">{group.document.number}</span>
                    {group.document.external_number && (
                      <span className="books-muted"> · shop&rsquo;s no. {group.document.external_number}</span>
                    )}
                  </dd>
                </div>
              )}
              <div>
                <dt>Category</dt>
                <dd>{first.category_name}</dd>
              </div>
              <div>
                <dt>Paid with</dt>
                <dd>
                  {first.account === 'owner' ? 'Your own money' : PAID_WITH_LABEL[first.account]}
                </dd>
              </div>
              {group.ownMoney !== null && (
                <div>
                  <dt>Your money in</dt>
                  <dd>
                    {euroCents(group.ownMoney)}
                    <span className="books-muted">
                      {' '}
                      put into the business. Not income, and the cost still counts.
                    </span>
                  </dd>
                </div>
              )}
              {first.counterparty_address && (
                <div>
                  <dt>Paid to</dt>
                  <dd className="books-pre">{first.counterparty_address}</dd>
                </div>
              )}
              {group.main.map((e) => (
                <div key={e.entry_id}>
                  <dt>VAT</dt>
                  {Number(e.vat_rate ?? 0) === 0 ? (
                    <dd>
                      None <span className="books-muted">on {euroCents(Number(e.gross))}</span>
                    </dd>
                  ) : (
                    <dd>
                      {euroCents(Number(e.vat_amount))} at {Number(e.vat_rate)}%
                      <span className="books-muted"> of {euroCents(Number(e.gross))}</span>
                    </dd>
                  )}
                </div>
              ))}
            </>
          )}
          {isIncome && (
            <>
              <div>
                <dt>Paid with</dt>
                <dd>{first.account === 'bank' ? 'Card' : 'Cash'}</dd>
              </div>
              {group.main.map((e) => (
                <div key={e.entry_id}>
                  <dt>{e.category_name}</dt>
                  <dd>
                    {euroCents(Number(e.gross))}
                    <span className="books-muted">
                      {' '}
                      incl. {euroCents(Number(e.vat_amount))} VAT ({Number(e.vat_rate)}%)
                    </span>
                  </dd>
                </div>
              ))}
            </>
          )}
          {group.kind !== 'expense' && group.kind !== 'correction' && !isIncome && (
            <div>
              <dt>{first.direction === 'in' ? 'Into' : 'Out of'}</dt>
              <dd>{PAID_WITH_LABEL[first.account]}</dd>
            </div>
          )}
          {first.note && (
            <div>
              <dt>{isExpense ? 'What for' : 'Note'}</dt>
              <dd>{first.note}</dd>
            </div>
          )}
          {group.reason && (
            <div>
              <dt>Why</dt>
              <dd>{group.reason}</dd>
            </div>
          )}
          <div>
            <dt>Entered</dt>
            <dd>
              {new Date(group.enteredAt).toLocaleString(undefined, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </dd>
          </div>
        </dl>

        {files.length > 0 && (
          <div className="books-sheet-receipts">
            {files.map((f) =>
              f.content_type === 'image/jpeg' ? (
                <a key={f.file_id} href={fileUrl(f.file_id)} target="_blank" rel="noreferrer">
                  <img src={fileUrl(f.file_id, true)} alt={`Receipt ${number ?? ''}`} />
                  <span>{number}</span>
                </a>
              ) : (
                <a key={f.file_id} href={fileUrl(f.file_id)} target="_blank" rel="noreferrer">
                  <span className="books-receipt-doc" aria-hidden>
                    {f.content_type === 'application/pdf' ? 'PDF' : 'XML'}
                  </span>
                  <span>{number}</span>
                </a>
              ),
            )}
          </div>
        )}
        {group.missingReceipt === 'later' && (
          <p className="books-explain books-explain-warn">
            <strong>Receipt to follow.</strong> When you find it, write{' '}
            <span className="books-number">{number}</span> on it and attach a photo below.
          </p>
        )}
        {group.missingReceipt && group.missingReceipt !== 'later' && (
          <p className="books-explain">
            <strong>{NO_RECEIPT_LABEL[group.missingReceipt]}.</strong> Saved without VAT. The
            accountant&rsquo;s report will list it as a self-made receipt to sign.
          </p>
        )}
        {isIncome && live && (
          <p className="books-explain">
            Booked from the groom. To change it, edit the visit: the books correct themselves and
            keep the old figures visible.
          </p>
        )}
        {group.corrected && (
          <p className="books-muted">
            This entry was corrected. The correction is in the list, with its reason.
          </p>
        )}

        {problem !== '' && (
          <p className="books-problem" role="alert">
            {problem}
          </p>
        )}

        {cancelling ? (
          <div className="books-cancel">
            <div className="field">
              <label htmlFor="cancel_reason">Why cancel it?</label>
              <input
                id="cancel_reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. entered twice"
                disabled={busy}
              />
            </div>
            <div className="actions inline-actions">
              <button type="button" className="ghost" onClick={() => setCancelling(false)} disabled={busy}>
                Keep it
              </button>
              <button
                type="button"
                className={`danger${busy ? ' btn-busy' : ''}`}
                onClick={() => void cancelEntry()}
                disabled={busy}
              >
                Cancel entry
              </button>
            </div>
          </div>
        ) : (
          <div className="books-sheet-actions">
            {live && isExpense && files.length === 0 && (
              // The thing to do while a receipt is awaited; just possible otherwise.
              <label
                className={`books-attach${group.missingReceipt === 'later' ? '' : ' books-attach-quiet'}${busy ? ' btn-busy' : ''}`}
              >
                <input
                  type="file"
                  accept="image/*,application/pdf,.pdf,.xml,text/xml,application/xml"
                  className="visually-hidden"
                  onChange={(e) => void attach(e.target.files?.[0] ?? null)}
                  disabled={busy}
                />
                Attach receipt
              </label>
            )}
            {isIncome && first.visit_id !== null && !group.title.endsWith('(deleted)') && (
              <div className="books-sheet-main">
                <button
                  type="button"
                  onClick={() => onOpenVisit(first.visit_id!, group.title.split(' · ')[0])}
                  disabled={busy}
                >
                  Open the visit
                </button>
              </div>
            )}
            {isExpense && (
              <div className="books-sheet-main">
                {live && (
                  <button type="button" onClick={() => onCorrect(group)} disabled={busy}>
                    Correct
                  </button>
                )}
                {group.kind === 'expense' && (
                  <button type="button" onClick={() => onLogAgain(group)} disabled={busy}>
                    Log again
                  </button>
                )}
              </div>
            )}
            <div className="books-sheet-foot">
              {live && !isIncome ? (
                <button type="button" className="linkish books-cancel-link" onClick={() => setCancelling(true)} disabled={busy}>
                  Cancel entry
                </button>
              ) : (
                <span />
              )}
              <button type="button" className="linkish" onClick={onClose} disabled={busy}>
                Close
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

// ---------------------------------------------------------------------------

function OwnerMoneyForm({
  setup,
  onSaved,
  onCancel,
}: {
  setup: MoneySetup
  onSaved: (saved: MoneySaved) => void
  onCancel: () => void
}) {
  const [direction, setDirection] = useState<'in' | 'out'>('in')
  const [account, setAccount] = useState<'cash' | 'bank'>('cash')
  const [amount, setAmount] = useState('')
  const [happenedOn, setHappenedOn] = useState(setup.today)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function save(): Promise<void> {
    const value = amountOf(amount)
    if (value === null) {
      setProblem('Enter the amount.')
      return
    }
    setBusy(true)
    setProblem('')
    try {
      onSaved(
        await saveOwnerMoney({
          happened_on: happenedOn,
          direction,
          account,
          amount: value.toFixed(2),
          note: note.trim() === '' ? null : note.trim(),
        }),
      )
    } catch (err) {
      setProblem(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <section className="books-form" aria-labelledby="owner-title">
      <header className="books-form-head">
        <h2 id="owner-title" className="books-form-title">
          Owner money
        </h2>
      </header>
      <Segmented
        name="owner_dir"
        label="Which way"
        hideLabel
        options={[
          { value: 'in', label: 'Put money in' },
          { value: 'out', label: 'Took money out' },
        ]}
        value={direction}
        onChange={setDirection}
        disabled={busy}
      />
      <AmountInput
        id="owner_amount"
        label={direction === 'in' ? 'How much went in' : 'How much came out'}
        value={amount}
        onChange={(v) => {
          setAmount(v)
          setProblem('')
        }}
        disabled={busy}
        autoFocus
      />
      <div className="rows">
        {setup.bank_enabled && (
          <Segmented
            name="owner_account"
            label={direction === 'in' ? 'Into' : 'Out of'}
            options={(['cash', 'bank'] as const).map((a) => ({ value: a, label: PAID_WITH_LABEL[a] }))}
            value={account}
            onChange={setAccount}
            disabled={busy}
          />
        )}
        <DateLine
          id="owner_date"
          label="Date"
          value={happenedOn}
          onChange={setHappenedOn}
          min={setup.starts_on}
          max={setup.today}
          today={setup.today}
          disabled={busy}
        />
        <div className="field">
          <label htmlFor="owner_note">Note</label>
          <input
            id="owner_note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={direction === 'in' ? 'e.g. to cover change' : 'e.g. for the week'}
            disabled={busy}
          />
        </div>
      </div>
      {direction === 'in' && (
        <p className="field-note">
          Paid a bill from your own pocket? Add it as an expense, paid with <em>My own money</em>.
        </p>
      )}
      {problem !== '' && (
        <p className="books-problem" role="alert">
          {problem}
        </p>
      )}
      <FormActions
        onCancel={onCancel}
        onSave={() => void save()}
        saveLabel={`Save${amountOf(amount) ? ` · ${euroCents(amountOf(amount) as number)}` : ''}`}
        busy={busy}
      />
    </section>
  )
}

// ---------------------------------------------------------------------------

/** What the pop-up says after an expense or owner money is saved. */
function savedSummary(saved: MoneySaved): MoneyDone {
  const expenses = saved.entries.filter((e) => e.kind === 'expense')
  const first = expenses[0] ?? saved.entries[0]
  if (expenses.length === 0) {
    // Owner money: in or out, cash box or bank.
    const into = first?.direction === 'in'
    return {
      title: into ? 'Money put in' : 'Money taken out',
      amount: euroCents(Number(first?.gross ?? 0)),
      detail: `${first ? PAID_WITH_LABEL[first.account] : ''}${first?.note ? ` · ${first.note}` : ''}`,
      note: into
        ? 'Not income: your own money, now in the business.'
        : 'Not a cost: money from the business, now yours.',
    }
  }
  const total = expenses.reduce((sum, e) => sum + Number(e.gross), 0)
  const ownMoney = saved.entries.some((e) => e.kind === 'owner_contribution')
  const noReceipt = first.no_receipt_reason
  const hasPhoto = (first.document?.files.length ?? 0) > 0
  const year = first.happened_on.slice(0, 4)
  return {
    title: 'Expense saved',
    amount: `−${euroCents(total)}`,
    detail: [first.counterparty, first.category_name, ownMoney ? 'paid with your own money' : null]
      .filter(Boolean)
      .join(' · '),
    number: saved.document_number,
    numberHint:
      hasPhoto || noReceipt === null
        ? 'Write this on the paper receipt:'
        : noReceipt === 'later'
          ? 'Write this on the receipt when you have it:'
          : 'The self-made receipt’s number:',
    note:
      noReceipt === 'later' && !hasPhoto
        ? `Then add a photo from the entry, and file the paper in the ${year} folder.`
        : noReceipt !== null && !hasPhoto
          ? `${NO_RECEIPT_LABEL[noReceipt]}: the accountant’s report lists it to sign.`
          : `File it in the ${year} folder, in number order.`,
    another: true,
  }
}
