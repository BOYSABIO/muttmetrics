import { useEffect, useState, type ReactNode } from 'react'
import {
  errorMessage,
  fetchMetricsPeriod,
  fetchMoneySummary,
  type MetricsPeriodOut,
  type PeriodMoney,
} from './api'
import { addDays, formatShortDate, mondayOf, parseISODate, toISODate, todayISODate } from './dates'
import './ThisWeek.css'
import { AllTimeLink, DayStrip, HeroCard, RecentCard, StandingPanel, TimingCard } from './ThisWeekCards'
import { PeriodHeader } from './PeriodPicker'
import { PixelDog } from './PixelDogs'
import { DashboardSkeleton } from './ui'
import {
  monthColumns,
  nextMilestone,
  rentWithoutVat,
  summaryWithoutVat,
  weekColumns,
} from './thisWeekModel'
import { usePeriod } from './usePeriod'

const DEFAULT_BUFFER_MINUTES = 240
const MODE_STORAGE_KEY = 'muttmetrics.metricsMode'

type ThisWeekProps = {
  onLogVisit: () => void
  /** The next days' bookings, beside the numbers; not for a period that's over. */
  comingUp?: ReactNode
}

/** The answer to one request, tagged with the request it answers. */
type LoadResult = {
  key: string
  data: MetricsPeriodOut | null
  /** Revenue, expenses, profit for the same range (#269). */
  books: PeriodMoney | null
  /** The same for the period before, to compare profit with. */
  previousBooks: PeriodMoney | null
  error: string
}

/** The books for a range; null when they can't say (none yet, or offline). */
async function loadBooks(start?: string, end?: string): Promise<PeriodMoney | null> {
  try {
    return await fetchMoneySummary(start, end)
  } catch (err) {
    console.error(err)
    return null
  }
}

/**
 * Home: how it's going, for a week, a month or all time (0.12.0). Read top
 * to bottom in the order it matters: profit, the grooms, hours and € / hour
 * behind it, the cash box and the rent, with the next days' bookings beside
 * them (under them on a phone); then the days beside € / hour by coat. Each number shows once. Timing and all time are quiet lines below.
 */
export function ThisWeek({ onLogVisit, comingUp }: ThisWeekProps) {
  const period = usePeriod(MODE_STORAGE_KEY)
  const { mode } = period
  const [result, setResult] = useState<LoadResult | null>(null)

  // "Loading" is not stored: it is simply "the last answer we have is for a
  // different request". That way the panels can never show last week's
  // numbers under this week's title.
  const thisMonday = toISODate(mondayOf(new Date()))
  const requestKey = period.key
  const loading = result?.key !== requestKey
  const data = loading ? null : result.data
  const books = loading ? null : result.books
  const previousBooks = loading ? null : result.previousBooks
  const error = loading ? '' : result.error

  useEffect(() => {
    let cancelled = false
    void (async () => {
      let next: LoadResult
      // All time asks for the current week as the carrier: the payload still
      // includes `recent` and `all_time` without a dedicated range endpoint.
      const start = mode === 'all' ? thisMonday : period.start
      const end = mode === 'all' ? toISODate(addDays(parseISODate(thisMonday), 6)) : period.end
      try {
        const booksRequest = mode === 'all' ? loadBooks() : loadBooks(start, end)
        const fetched = await fetchMetricsPeriod(start, end, DEFAULT_BUFFER_MINUTES)
        // The same days before (clipped while this period runs), for profit's ↑/↓.
        const before = mode === 'all' ? null : fetched.previous_period
        const previousBooks = before ? await loadBooks(before.start, before.end) : null
        next = {
          key: requestKey,
          data: fetched,
          books: await booksRequest,
          previousBooks,
          error: '',
        }
      } catch (err) {
        console.error(err)
        next = {
          key: requestKey,
          data: null,
          books: null,
          previousBooks: null,
          error: errorMessage(err),
        }
      }
      if (!cancelled) setResult(next)
    })()
    return () => {
      cancelled = true
    }
  }, [mode, period.start, period.end, requestKey, thisMonday])

  // Home shows money without VAT (#269); the rate is Money's setting.
  const vatRate = data?.income_vat_rate ?? books?.income_vat_rate ?? 19
  const allTime = data?.all_time ?? null
  const rawSummary = mode === 'all' ? allTime?.summary : data?.summary
  const summary = rawSummary ? summaryWithoutVat(rawSummary, vatRate) : undefined
  const previousRaw = mode === 'all' ? null : (data?.previous_period?.summary ?? null)
  const previous = previousRaw ? summaryWithoutVat(previousRaw, vatRate) : null
  const rent = data?.rent ? rentWithoutVat(data.rent) : null

  // No grooms and no money either. A week with only an expense in it still has
  // a profit to show.
  const moneyMoved =
    books !== null &&
    (Number(books.totals.income_net) !== 0 || Number(books.totals.expenses_net) !== 0)
  const empty =
    mode === 'all'
      ? allTime === null || (summary !== undefined && summary.visit_count === 0)
      : summary !== undefined && summary.visit_count === 0 && !moneyMoved
  const minN = data?.min_n
  const today = todayISODate()
  const capMinutes = data?.buffer_minutes ?? DEFAULT_BUFFER_MINUTES
  const recent = data?.recent ?? null
  const recentDays = data?.recent_days ?? null
  const hasEstimates = recent !== null && (recent.overrun.n > 0 || recent.p90_miss.n > 0)
  const showRecent = recent !== null && recentDays !== null

  const columns =
    data === null || mode === 'all'
      ? []
      : mode === 'week'
        ? weekColumns(data.start, data.utilization, capMinutes, today)
        : monthColumns(
            data.start,
            data.end,
            data.utilization_weeks,
            data.utilization,
            capMinutes,
            today,
          )

  const periodKey = mode === 'all' ? (allTime?.first_visit_date ?? 'all') : period.start
  const upcoming = period.away ? null : (comingUp ?? null)
  const showBody = data !== null && minN !== undefined && (mode === 'all' || summary !== undefined)

  return (
    <div className="this-week">
      <PeriodHeader
        title={period.title}
        period={period}
        allLabel={allTime ? `Since ${formatShortDate(allTime.first_visit_date)}` : 'Since day one'}
      />

      {error !== '' && (
        <p className="status" role="alert">
          {error}
        </p>
      )}

      {/* The numbers first; what's coming beside them, or under them on a phone. */}
      <div className={upcoming === null ? 'tw-top' : 'tw-top has-side'}>
        <div className="tw-top-main">
          {loading && (
            <DashboardSkeleton
              label={
                mode === 'all' ? 'Loading all time…' : mode === 'week' ? 'Loading week…' : 'Loading month…'
              }
            />
          )}
          {showBody && (
            <div className="this-week-body" key={periodKey}>
              {empty ? (
                <>
                <section className="tw-card this-week-empty" aria-label="Empty period">
                  <PixelDog who="collie" className="this-week-empty-dog" />
                  <p className="this-week-empty-title">
                    {mode === 'all'
                      ? 'No grooms logged yet'
                      : mode === 'week'
                        ? 'No grooms logged this week'
                        : 'No grooms logged this month'}
                  </p>
                  <button type="button" className="primary" onClick={onLogVisit}>
                    Log a visit
                  </button>
                </section>
                {mode !== 'all' && (
                  <StandingPanel mode={mode} books={books} rent={rent} allTime={allTime} />
                )}
                </>
              ) : summary !== undefined && minN !== undefined ? (
                <>
                  <HeroCard
                    mode={mode}
                    summary={summary}
                    previous={previous}
                    partial={mode === 'all' ? false : (data.previous_is_partial ?? false)}
                    minN={minN}
                    milestone={
                      mode === 'all' && allTime ? nextMilestone(allTime.summary.visit_count) : undefined
                    }
                    rent={rent}
                    allTime={allTime}
                    books={books}
                    previousBooks={previousBooks}
                  />
                </>
              ) : null}
            </div>
          )}
        </div>
        {upcoming}
      </div>

      {showBody && (
        <div className="this-week-body" key={`${periodKey}-more`}>
          {/* Side by side on a computer, one under the other on a phone. */}
          <div className="tw-grid">
            {mode !== 'all' && !empty && (
              <DayStrip mode={mode} columns={columns} capMinutes={capMinutes} />
            )}
            {showRecent && recent.summary.visit_count > 0 && (
              <RecentCard recent={recent} days={recentDays} vatRate={vatRate} />
            )}
          </div>
          <div className="tw-closing">
            {mode !== 'all' && allTime && (
              <AllTimeLink allTime={allTime} onOpen={() => period.setMode('all')} />
            )}
            {showRecent && hasEstimates && (
              // For pricing later, not a daily glance: there, one tap away.
              <details className="tw-more">
                <summary>
                  <span>Timing</span>
                  <span className="tw-more-hint">how long grooms took against the estimate</span>
                </summary>
                <TimingCard recent={recent} days={recentDays} />
              </details>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
