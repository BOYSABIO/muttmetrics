/**
 * The cards of the This week screen (0.6.5). Each one gets numbers the API
 * already decided (MIN_N in SQL) and only lays them out.
 */

import type { CSSProperties } from 'react'
import type { AllTimeOut, MetricsPeriodBlock, PeriodMoney, PeriodSummary, RentMonth } from './api'
import { formatShortDate, parseISODate, todayISODate } from './dates'
import { useCountUp } from './motion'
import { PixelDog } from './PixelDogs'
import { PawMark } from './ui'
import {
  type Delta,
  type StripColumn,
  coatInsight,
  coatLabel,
  comparisonLabel,
  estimateInsight,
  formatCap,
  formatHours,
  afterRent,
  cellWithoutVat,
  formatMoney,
  formatSignedMoney,
  moneyDelta,
  nextMilestone,
  rateText,
  rentLine,
  summaryWithoutVat,
  sortCoatCells,
  summaryDeltas,
} from './thisWeekModel'

function DeltaTag({ delta, label }: { delta: Delta; label?: string }) {
  const arrow = delta.dir === 'up' ? '↑' : delta.dir === 'down' ? '↓' : '→'
  return (
    <span className={`tw-delta tw-delta-${delta.dir}`}>
      <span aria-hidden>{arrow}</span> {delta.text}
      {label ? <span className="tw-delta-label"> {label}</span> : null}
    </span>
  )
}

/** One number in a panel: its name, the number, and one quiet line under it. */
function Stat({
  title,
  value,
  unit,
  delta,
  sub,
  progress,
  className,
}: {
  title: string
  value: string
  /** Small words after the number: "to go", "to 100". */
  unit?: string
  /** ↑ / ↓ against the period before. */
  delta?: Delta | null
  /** Or a plain line: "since 2 Mar". */
  sub?: string | null
  /** 0–1: a bar under the number. */
  progress?: number
  className?: string
}) {
  return (
    <article className={`tw-stat${className ? ` ${className}` : ''}`}>
      <h3 className="tw-stat-title">{title}</h3>
      <p className="tw-stat-value">
        {value}
        {unit ? <span className="tw-stat-unit"> {unit}</span> : null}
      </p>
      {progress !== undefined ? (
        <div className="tw-milestone-track" aria-hidden>
          <span className="tw-milestone-fill" style={{ width: `${progress * 100}%` }} />
        </div>
      ) : null}
      {delta ? <DeltaTag delta={delta} /> : sub ? <p className="tw-stat-sub">{sub}</p> : null}
    </article>
  )
}

/** What made the profit: revenue and expenses, as two plain figures. */
function InOut({ revenue, expenses }: { revenue: number; expenses: number }) {
  return (
    <dl className="tw-inout">
      <div className="tw-inout-fig">
        <dt>Revenue</dt>
        <dd>{formatMoney(revenue)}</dd>
      </div>
      <div className="tw-inout-fig">
        <dt>Expenses</dt>
        <dd>{formatMoney(expenses)}</dd>
      </div>
    </dl>
  )
}

// ---------------------------------------------------------------------------

export function HeroCard({
  mode,
  summary,
  previous,
  partial,
  minN,
  milestone,
  rent,
  allTime,
  books,
  previousBooks,
}: {
  mode: 'week' | 'month' | 'all'
  /** Amounts already without VAT (summaryWithoutVat). */
  summary: PeriodSummary
  previous: PeriodSummary | null
  /** The previous period is clipped to the same elapsed days. */
  partial: boolean
  minN: number
  /** Progress toward the next groom milestone — all-time mode only. */
  milestone?: { toGo: number; next: number; progress: number }
  /** The month's rent against its revenue (#229), without VAT — week and month. */
  rent?: RentMonth | null
  /** All-time totals, for "after rent" — all-time mode only. */
  allTime?: AllTimeOut | null
  /** The books for the same range (#269); null when they can't say. */
  books?: PeriodMoney | null
  /** The books for the period before, to compare profit with. */
  previousBooks?: PeriodMoney | null
}) {
  const rentSince = mode === 'all' && allTime ? afterRent(allTime) : null
  const deltas = mode === 'all' ? null : summaryDeltas(summary, previous)
  const tips = summary.revenue_inc_tip - summary.revenue_ex_tip
  const rate = rateText(summary.eur_per_hour_inc_tip)
  // A range the books cover (it ends on or after their start).
  const inBooks = books != null && books.end >= books.books_start
  // Profit leads whenever the books can say it; before them, revenue.
  const profitLed = inBooks
  const headline = profitLed ? Number(books.totals.profit) : summary.revenue_inc_tip
  const previousInBooks =
    previousBooks != null && previousBooks.end >= previousBooks.books_start
  const headlineDelta =
    mode === 'all'
      ? null
      : profitLed
        ? previousInBooks
          ? moneyDelta(Number(books.totals.profit), Number(previousBooks.totals.profit))
          : null
        : (deltas?.takeHome ?? null)
  const aria =
    mode === 'week' ? 'Week headlines' : mode === 'month' ? 'Month headlines' : 'All-time headlines'
  // The headline numbers count to their value (from the last period's, when
  // you step between weeks), so a change reads as a change.
  const value = useCountUp(headline, 'hero.headline')
  const grooms = useCountUp(summary.visit_count, 'hero.grooms')
  const rateValue = useCountUp(summary.eur_per_hour_inc_tip.value ?? 0, 'hero.rate')
  const rentNow = mode !== 'all' && rent ? rentLine(rent) : null
  return (
    <section className="tw-headlines" aria-label={aria}>
      {/* The wrapper only gives the guard dog an edge to look over: he keeps
          an eye on the money from behind the card. */}
      <div className="tw-hero-wrap">
        <PixelDog who="guard" peek className="tw-hero-guard" />
        <div className={`tw-card tw-hero${profitLed ? ' tw-hero-books' : ''}`}>
          <PawMark className="tw-hero-mark" />
          <div className="tw-hero-main">
            <div className="tw-hero-head">
              <h2 className="tw-label">
                {profitLed ? 'Profit' : 'Revenue'}
                {mode === 'all' && profitLed ? ` since ${formatShortDate(books.books_start)}` : ''}
              </h2>
              {/* Said once, for every amount on Home. */}
              <p className="tw-hero-vat">without VAT</p>
            </div>
            <p className={headline < 0 ? 'tw-hero-value tw-hero-value-loss' : 'tw-hero-value'}>
              {formatSignedMoney(value)}
            </p>
            {headlineDelta ? (
              <p className="tw-hero-compare">
                <DeltaTag
                  delta={headlineDelta}
                  label={comparisonLabel(mode as 'week' | 'month', partial)}
                />
              </p>
            ) : null}
            {!profitLed && tips > 0 ? (
              <p className="tw-hero-sub">incl. {formatMoney(tips)} tips</p>
            ) : null}
          </div>
          {/* What made the number. */}
          {profitLed ? (
            <InOut
              revenue={Number(books.totals.income_net)}
              expenses={Number(books.totals.expenses_net)}
            />
          ) : null}
        </div>
      </div>
      <div className="tw-panels">
        {/* The work behind the number, against the period before. */}
        <div className="tw-panel">
          <Stat title="Grooms" value={String(Math.round(grooms))} delta={deltas?.grooms} />
          <Stat
            title="Hours"
            value={formatHours(summary.groomed_minutes)}
            delta={deltas?.hours}
          />
          <Stat
            title="€/hour"
            value={rate !== null ? formatMoney(rateValue) : '—'}
            delta={rate !== null ? deltas?.eurPerHour : null}
            sub={rate === null ? `after ${minN} grooms` : null}
          />
        </div>
        {/* Where things stand, whatever the period: the cash, the rent, and the
            hours groomed since day one (they count towards the master title). */}
        <div className="tw-panel">
          {inBooks ? (
            <Stat
              title="Cash box"
              value={formatSignedMoney(Number(books.totals.cash_box))}
              sub={
                mode !== 'all' && books.end < todayISODate()
                  ? `on ${formatShortDate(books.end)}`
                  : 'in the box now'
              }
            />
          ) : null}
          {rent && rentNow ? (
            <Stat
              className={`tw-rent${rentNow.covered ? ' tw-rent-covered' : ''}`}
              title={`${parseISODate(rent.month_start).toLocaleDateString(undefined, { month: 'short' })} rent`}
              value={rentNow.covered ? 'Covered' : rentNow.rest.replace(/ to go$/, '')}
              unit={rentNow.covered ? undefined : 'to go'}
              progress={rentNow.progress}
              sub={rentNow.covered ? rentNow.rest : `of ${formatMoney(rent.rent)}`}
            />
          ) : null}
          {milestone ? (
            <Stat
              title="Milestone"
              value={String(milestone.toGo)}
              unit={`to ${milestone.next}`}
              progress={milestone.progress}
              sub="grooms"
            />
          ) : null}
          {rentSince ? (
            <Stat
              title="After rent"
              value={formatMoney(Math.abs(rentSince.after))}
              sub={`${rentSince.after >= 0 ? 'left' : 'to cover'} since ${rentSince.since}`}
            />
          ) : null}
          {mode !== 'all' && allTime ? (
            <Stat
              title="Total hours"
              value={formatHours(allTime.summary.groomed_minutes)}
              sub={`since ${formatShortDate(allTime.first_visit_date)}`}
            />
          ) : null}
        </div>
      </div>
    </section>
  )
}

/**
 * Is the rent covered yet? (#229) The month's revenue (without VAT) filling its rent,
 * which is due on the 1st; once covered, what's on top. The guard dog over
 * the card is the one keeping an eye on it. Also on the empty week's card:
 * on a Monday before the first groom, the month's rent still counts.
 */
export function RentBar({ rent, className }: { rent: RentMonth; className?: string }) {
  const line = rentLine(rent)
  return (
    <div
      className={`tw-milestone tw-hero-milestone tw-rent${line.covered ? ' tw-rent-covered' : ''}${className ? ` ${className}` : ''}`}
    >
      <div className="tw-milestone-track" aria-hidden>
        <span className="tw-milestone-fill" style={{ width: `${line.progress * 100}%` }} />
      </div>
      <p className="tw-milestone-text">
        {line.month} rent: <strong>{line.main}</strong> · {line.rest}
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------

export function DayStrip({
  mode,
  columns,
  capMinutes,
}: {
  mode: 'week' | 'month'
  columns: StripColumn[]
  capMinutes: number
}) {
  // Week bars are scaled so the cap line sits at 80% height; a long day pokes above it.
  const capRef = mode === 'week' ? capMinutes : 0
  const max = Math.max(1, capRef * 1.25, ...columns.map((c) => c.minutes))
  const capPct = (capMinutes / max) * 100
  const overTotal = columns.reduce((s, c) => s + c.overDays, 0)
  return (
    <section className="tw-card" aria-label={mode === 'week' ? 'Day by day' : 'Week by week'}>
      <div className="tw-card-head">
        <h2 className="tw-label">{mode === 'week' ? 'Day by day' : 'Week by week'}</h2>
        <span className="tw-card-note">
          {overTotal > 0
            ? `${overTotal} ${overTotal === 1 ? 'day' : 'days'} over ${formatCap(capMinutes)}`
            : `Cap ${formatCap(capMinutes)} a day`}
        </span>
      </div>
      <ol
        className={`tw-strip tw-strip-${mode}`}
        style={{ '--cap': `${capPct}%` } as CSSProperties}
      >
        {columns.map((c) => {
          const pct = c.minutes > 0 ? Math.max(4, (c.minutes / max) * 100) : 0
          const cls = [
            'tw-strip-col',
            c.isToday ? 'is-today' : '',
            c.isFuture ? 'is-future' : '',
            c.overDays > 0 ? 'is-over' : '',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <li key={c.key} className={cls}>
              <span className="tw-strip-amount">{c.minutes > 0 ? formatHours(c.minutes) : ''}</span>
              <span className="tw-strip-track">
                {pct > 0 && <span className="tw-strip-bar" style={{ height: `${pct}%` }} />}
              </span>
              <span className="tw-strip-label">{c.label}</span>
              <span className="tw-strip-n">
                {c.grooms > 0 ? `${c.grooms} ${c.grooms === 1 ? 'dog' : 'dogs'}` : '·'}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

// ---------------------------------------------------------------------------

export function RecentCard({
  recent,
  days,
  vatRate,
}: {
  recent: MetricsPeriodBlock
  days: number
  /** €/hour without the VAT inside prices, like the rest of Home (#269). */
  vatRate: number
}) {
  const minN = recent.min_n
  const cells = sortCoatCells(recent.eur_per_hour.map((c) => cellWithoutVat(c, vatRate)))
  const summary = summaryWithoutVat(recent.summary, vatRate)
  const ready = cells.filter((c) => c.eur_per_hour_inc_tip.value !== null)
  const filling = cells.filter((c) => c.eur_per_hour_inc_tip.value === null)
  const max = Math.max(1, ...ready.map((c) => c.eur_per_hour_inc_tip.value as number))
  const rate = rateText(summary.eur_per_hour_inc_tip)
  return (
    <section className="tw-card" aria-label="Euro per hour by coat">
      <div className="tw-card-head">
        <h2 className="tw-label">€ / hour by coat</h2>
        <span className="tw-card-note">last {days} days</span>
      </div>
      {cells.length > 0 && (
        <>
          <p className="tw-insight">{coatInsight(cells, minN, days)}</p>
          {ready.length > 0 && (
            <ul className="tw-coat-list">
              {ready.map((c) => {
                const v = c.eur_per_hour_inc_tip.value as number
                return (
                  <li key={`${c.condition_score}-${c.shaved_down}`} className="tw-coat-row">
                    <span className="tw-coat-label">{coatLabel(c.condition_score, c.shaved_down)}</span>
                    <span className="tw-coat-track" aria-hidden>
                      <span className="tw-coat-fill" style={{ width: `${(v / max) * 100}%` }} />
                    </span>
                    <span className="tw-coat-value">
                      {formatMoney(v)}
                      <span className="tw-coat-n"> · {c.n}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
      <p className="tw-recent-foot">
        {rate !== null ? `Average ${rate}` : `The average needs ${minN} grooms`} ·{' '}
        {recent.summary.visit_count} {recent.summary.visit_count === 1 ? 'groom' : 'grooms'}
        {filling.length > 0
          ? ` · still filling up: ${filling
              .map((f) => `${coatLabel(f.condition_score, f.shaved_down)} ${f.n}/${minN}`)
              .join(', ')}`
          : ''}
      </p>
    </section>
  )
}

// ---------------------------------------------------------------------------

/** Only rendered once visits carry a time estimate (none do yet). */
export function TimingCard({ recent, days }: { recent: MetricsPeriodBlock; days: number }) {
  const minN = recent.min_n
  const over = recent.overrun.avg_minutes.value
  const miss = recent.p90_miss.rate.value
  const b = recent.estimate_bands
  const bands = [
    { key: 'p50', label: 'Within the typical time', count: b.within_p50 },
    { key: 'p90', label: 'Longer, within the worst case', count: b.within_p90 },
    { key: 'past', label: 'Past the worst case', count: b.past_p90 },
  ]
  return (
    <section className="tw-card" aria-label="Timing">
      <div className="tw-card-head">
        <h2 className="tw-label">Time vs estimate</h2>
        <span className="tw-card-note">last {days} days</span>
      </div>
      <p className="tw-insight">{estimateInsight(b, minN)}</p>
      {b.enough && (
        <>
          <div className="tw-bands" aria-hidden>
            {bands.map((band) =>
              band.count > 0 ? (
                <span
                  key={band.key}
                  className={`tw-band tw-band-${band.key}`}
                  style={{ flexGrow: band.count }}
                />
              ) : null,
            )}
          </div>
          <ul className="tw-band-legend">
            {bands.map((band) => (
              <li key={band.key}>
                <span className={`tw-band-swatch tw-band-${band.key}`} aria-hidden />
                <span className="tw-band-label">{band.label}</span>
                <span className="tw-band-count">
                  {band.count}
                  <span className="tw-band-pct"> · {Math.round((band.count / b.n) * 100)}%</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="tw-pair tw-pair-small">
        <article className="tw-stat">
          <h3 className="tw-stat-title">Ran long</h3>
          <p className={over === null ? 'tw-stat-value tw-stat-value-thin' : 'tw-stat-value'}>
            {over === null
              ? `${recent.overrun.n}/${minN}`
              : `${over > 0 ? '+' : ''}${Math.round(over)} min`}
          </p>
          <span className="tw-delta tw-delta-none">on average</span>
        </article>
        <article className="tw-stat">
          <h3 className="tw-stat-title">Past worst case</h3>
          <p className={miss === null ? 'tw-stat-value tw-stat-value-thin' : 'tw-stat-value'}>
            {miss === null ? `${recent.p90_miss.n}/${minN}` : `${Math.round(miss * 100)}%`}
          </p>
          <span className="tw-delta tw-delta-none">
            {recent.p90_miss.miss_count} of {recent.p90_miss.n} grooms
          </span>
        </article>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------

/**
 * Week and month views: one line pointing at the All time view, so the
 * lifetime numbers live in one place (the All time hero) and aren't repeated.
 */
export function AllTimeLink({
  allTime,
  onOpen,
}: {
  allTime: AllTimeOut
  onOpen: () => void
}) {
  const s = allTime.summary
  const m = nextMilestone(s.visit_count)
  return (
    <button type="button" className="tw-alltime-link" onClick={onOpen}>
      <span className="tw-alltime-link-text">
        <strong>{s.visit_count}</strong> {s.visit_count === 1 ? 'groom' : 'grooms'} since{' '}
        {formatShortDate(allTime.first_visit_date)}
        <span className="tw-alltime-link-sep" aria-hidden>
          {' · '}
        </span>
        <strong>{m.toGo}</strong> to {m.next}
      </span>
      <span className="tw-alltime-link-go">
        All time <span aria-hidden>→</span>
      </span>
    </button>
  )
}
