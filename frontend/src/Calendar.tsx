import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react'
import { AddBooking } from './AddBooking'
import { errorMessage, fetchBookings, type Booking } from './api'
import { BookingCard, BookingMarks } from './BookingBlock'
import { BookingDialog } from './BookingDialog'
import './calendar.css'
import {
  daysShown,
  daySummary,
  hoursShown,
  layoutDay,
  placeLabel,
  stateLabel,
  stateOf,
  tintOf,
  toMinutes,
  toTime,
  writeCalendarMode,
  type CalendarMode,
  type CalendarView,
} from './calendarModel'
import { MonthGrid, MonthList } from './CalendarMonth'
import type { VisitStart } from './Capture'
import {
  addDays,
  addMonths,
  formatMonthYear,
  formatShortDate,
  formatWeekday,
  formatWeekRange,
  mondayOf,
  parseISODate,
  todayISODate,
  toISODate,
} from './dates'
import { reducedMotion, withTransition } from './motion'
import { ModeSwitch, RangeStepper } from './PeriodPicker'
import { IconCheck, ListSkeleton, Toast } from './ui'
import { useSwipe } from './useSwipe'
import { useWide } from './useWide'
import { WeekStrip, type CalendarDay } from './WeekStrip'

type Panel =
  | { name: 'booking'; id: number }
  | { name: 'new'; day: string; start: string | null }

const MODES: { mode: CalendarMode; label: string }[] = [
  { mode: 'week', label: 'Week' },
  { mode: 'month', label: 'Month' },
]

/** A tap in the week starts on a quarter past, half, … */
const SNAP_MINUTES = 15

/**
 * The groomer's calendar (ADR-005): what's booked, where, and what to remember.
 * A week with its hours (on a phone one day under the other), or a month to see
 * how full it is (CalendarMonth.tsx). He fills it in himself; a groom closes
 * its booking when it's saved.
 */
export function Calendar({
  view,
  onView,
  addNew,
  onStartVisit,
  onOpenPet,
  onOpenOwner,
}: {
  /** Kept by the app, so coming back from a pet finds the same page. */
  view: CalendarView
  onView: (view: CalendarView) => void
  /** Open with a new booking (＋ New → Booking); a new key asks again. */
  addNew: number | null
  onStartVisit: (start: VisitStart) => void
  onOpenPet: (petId: number) => void
  onOpenOwner: (ownerId: number) => void
}) {
  const wide = useWide()
  const today = todayISODate()
  const { mode, day } = view
  const { start, end } = daysShown(view)
  const month = day.slice(0, 7)
  const away = mode === 'week' ? today < start || today > end : !today.startsWith(month)
  const [data, setData] = useState<{ start: string; end: string; bookings: Booking[] } | null>(
    null,
  )
  const [failed, setFailed] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(
    addNew !== null ? { name: 'new', day: today, start: null } : null,
  )
  const [handledNew, setHandledNew] = useState(addNew)
  if (addNew !== null && addNew !== handledNew) {
    setHandledNew(addNew)
    setPanel({ name: 'new', day: today, start: null })
  }
  const [message, setMessage] = useState('')

  const load = useCallback(async (): Promise<void> => {
    try {
      setData({ start, end, bookings: await fetchBookings(start, end) })
      setFailed(false)
    } catch (error) {
      console.error(error)
      setFailed(true)
      setMessage(errorMessage(error))
    }
  }, [start, end])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!cancelled) await load()
    })()
    // He leaves it open, on the phone and the computer: catch up on looking back.
    const onLook = (): void => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onLook)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onLook)
    }
  }, [load])

  const bookings = useMemo(
    () => (data !== null && data.start === start && data.end === end ? data.bookings : null),
    [data, start, end],
  )
  const days = useMemo(() => {
    const all: CalendarDay[] = []
    for (let d = parseISODate(start); toISODate(d) <= end; d = addDays(d, 1)) {
      const iso = toISODate(d)
      all.push({ iso, bookings: (bookings ?? []).filter((b) => b.day === iso) })
    }
    return all
  }, [bookings, start, end])
  const open =
    panel?.name === 'booking'
      ? ((bookings ?? []).find((b) => b.booking_id === panel.id) ?? null)
      : null

  function go(next: CalendarView): void {
    withTransition(() => onView(next), next.day > day ? 'forward' : 'back')
  }

  function step(by: number): void {
    const from = parseISODate(day)
    const next: CalendarView = {
      mode,
      day: toISODate(mode === 'week' ? addDays(mondayOf(from), by * 7) : addMonths(from, by)),
    }
    // Back where today is: at today, not at the first day.
    const back =
      mode === 'week'
        ? daysShown(next).start === daysShown({ mode, day: today }).start
        : today.startsWith(next.day.slice(0, 7))
    go(back ? { mode, day: today } : next)
  }

  function switchMode(next: CalendarMode): void {
    writeCalendarMode(next)
    onView({ mode: next, day })
  }

  const showWeek = (of: string): void => {
    writeCalendarMode('week')
    withTransition(() => onView({ mode: 'week', day: of }), 'forward')
  }
  const add = (on: string, at: string | null): void =>
    setPanel({ name: 'new', day: on, start: at })
  const show = (b: Booking): void => setPanel({ name: 'booking', id: b.booking_id })

  return (
    <section className="calendar" aria-label="Calendar">
      <header className="app-header this-week-header">
        <div className="this-week-title-row">
          <h1>Calendar</h1>
          <div className="week-nav period-picker calendar-nav" role="group" aria-label="Period">
            <ModeSwitch modes={MODES} mode={mode} label="Week or month" onMode={switchMode} />
            <RangeStepper
              range={mode === 'week' ? formatWeekRange(start, end) : formatMonthYear(day)}
              unit={mode}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
            />
          </div>
        </div>
      </header>
      {away && (
        <button
          type="button"
          className="week-nav-today calendar-back"
          onClick={() => go({ mode, day: today })}
        >
          {mode === 'week' ? 'Back to this week' : 'Back to this month'}
        </button>
      )}

      {panel === null && <Toast message={message} onClear={() => setMessage('')} />}

      {bookings === null ? (
        failed ? (
          <div className="empty-state">
            <p className="step-meta">The calendar didn&apos;t load.</p>
            <button type="button" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : (
          <ListSkeleton rows={6} label="Loading the calendar…" />
        )
      ) : mode === 'month' ? (
        wide ? (
          <MonthGrid
            days={days}
            month={month}
            today={today}
            onAdd={add}
            onShow={show}
            onWeek={showWeek}
          />
        ) : (
          <MonthList
            days={days}
            month={month}
            today={today}
            picked={day}
            onPick={(iso) => onView({ mode, day: iso })}
            onAdd={add}
            onShow={show}
            onStep={step}
          />
        )
      ) : wide ? (
        <WeekGrid days={days} today={today} onAdd={add} onShow={show} />
      ) : (
        <WeekList
          key={start}
          days={days}
          today={today}
          openAt={day}
          onAdd={add}
          onShow={show}
          onStep={step}
        />
      )}

      {panel !== null && (panel.name === 'new' || open !== null) && (
        <BookingDialog
          key={panel.name === 'new' ? 'new' : panel.id}
          booking={open}
          day={panel.name === 'new' ? panel.day : today}
          start={panel.name === 'new' ? panel.start : null}
          onClose={() => setPanel(null)}
          onChanged={(line, saved) => {
            setPanel(null)
            setMessage(line)
            // Show where it went, also when that's another page.
            if (saved === undefined || (saved.day >= start && saved.day <= end)) void load()
            else go({ mode, day: saved.day })
          }}
          onStartVisit={onStartVisit}
          onOpenPet={onOpenPet}
          onOpenOwner={onOpenOwner}
        />
      )}
    </section>
  )
}

type WeekProps = {
  days: CalendarDay[]
  today: string
  onAdd: (day: string, start: string | null) => void
  onShow: (booking: Booking) => void
}

/** Phone: the days in one line, then the week as one list. */
function WeekList({
  days,
  today,
  openAt,
  onAdd,
  onShow,
  onStep,
}: WeekProps & {
  /** The day to start at: today, or the one picked in the month. */
  openAt: string
  onStep: (weeks: number) => void
}) {
  const list = useRef<HTMLDivElement>(null)
  const swipe = useSwipe(onStep)

  function scrollTo(day: string, behavior: ScrollBehavior): void {
    list.current?.querySelector(`[data-day="${day}"]`)?.scrollIntoView({ block: 'start', behavior })
  }
  useEffect(() => {
    // Monday is at the top already: leave the page where it is.
    if (days[0].iso !== openAt) scrollTo(openAt, 'auto')
    // Once per week shown (the list is keyed by week).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div ref={list} className="cal-phone" {...swipe}>
      <div className="cal-phone-strip">
        <WeekStrip
          days={days}
          today={today}
          selected={null}
          onPick={(day) => scrollTo(day, reducedMotion() ? 'auto' : 'smooth')}
        />
      </div>
      {days.map(({ iso, bookings }) => (
        <section
          key={iso}
          data-day={iso}
          className={`cal-day${iso === today ? ' is-today' : ''}${iso < today ? ' is-past' : ''}`}
          aria-label={`${formatWeekday(iso)} ${formatShortDate(iso)}`}
        >
          <h2 className="cal-day-date">
            {formatWeekday(iso)}
            <span className="cal-num">{parseISODate(iso).getDate()}</span>
          </h2>
          <div className="cal-day-body">
            {bookings.map((b) => (
              <BookingCard key={b.booking_id} booking={b} today={today} onOpen={onShow} />
            ))}
            <p className="cal-day-foot">
              {daySummary(bookings) || 'Nothing booked'}
              <AddBooking day={iso} onAdd={(on) => onAdd(on, null)} />
            </p>
          </div>
        </section>
      ))}
    </div>
  )
}

/** Minutes since midnight, moving on every half minute, for the line at "now". */
function useNow(): number {
  const read = (): number => {
    const d = new Date()
    return d.getHours() * 60 + d.getMinutes()
  }
  const [now, setNow] = useState(read)
  useEffect(() => {
    const id = window.setInterval(() => setNow(read()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

/** Computer: seven columns with the hours down the side. */
function WeekGrid({ days, today, onAdd, onShow }: WeekProps) {
  const now = useNow()
  // Where a click would book, shown under the pointer.
  const [ghost, setGhost] = useState<{ day: string; minute: number } | null>(null)
  const { first, last } = hoursShown(days.flatMap((d) => d.bookings))
  const firstMinute = first * 60
  const total = (last - first) * 60
  const pct = (minutes: number): string => `${(minutes / total) * 100}%`
  const nowShown = days.some((d) => d.iso === today) && now >= firstMinute && now <= last * 60

  function minuteAt(e: MouseEvent<HTMLDivElement>): number {
    const box = e.currentTarget.getBoundingClientRect()
    const minute = firstMinute + ((e.clientY - box.top) / box.height) * total
    return Math.floor(minute / SNAP_MINUTES) * SNAP_MINUTES
  }

  return (
    <div className="cal-grid" style={{ '--hours': last - first } as CSSProperties}>
      <div className="cal-corner" />
      {days.map(({ iso, bookings }) => (
        <header key={iso} className={`cal-head${iso === today ? ' is-today' : ''}`}>
          <h2>
            {formatWeekday(iso)}
            <span className="cal-num">{parseISODate(iso).getDate()}</span>
          </h2>
          <span className="cal-sum">{daySummary(bookings)}</span>
          <AddBooking day={iso} onAdd={(on) => onAdd(on, null)} />
        </header>
      ))}
      <div className="cal-hours" aria-hidden>
        {Array.from({ length: last - first - 1 }, (_, i) => (first + i + 1) * 60)
          // The hour under the "now" label steps aside.
          .filter((m) => !nowShown || Math.abs(m - now) > 18)
          .map((m) => (
            <span key={m} style={{ top: pct(m - firstMinute) }}>
              {toTime(m)}
            </span>
          ))}
        {nowShown && (
          <span className="cal-now-time" style={{ top: pct(now - firstMinute) }}>
            {toTime(now)}
          </span>
        )}
      </div>
      {days.map(({ iso, bookings }, i) => (
        // The ＋ in the day's header does the same for a keyboard.
        <div
          key={iso}
          className={`cal-col${iso === today ? ' is-today' : ''}${i > 4 ? ' is-weekend' : ''}`}
          onClick={(e) => onAdd(iso, toTime(minuteAt(e)))}
          onMouseMove={(e) =>
            setGhost(e.target === e.currentTarget ? { day: iso, minute: minuteAt(e) } : null)
          }
          onMouseLeave={() => setGhost(null)}
        >
          {ghost?.day === iso && (
            <span className="cal-ghost" style={{ top: pct(ghost.minute - firstMinute) }} aria-hidden>
              + {toTime(ghost.minute)}
            </span>
          )}
          {iso === today && nowShown && (
            <span className="cal-now" style={{ top: pct(now - firstMinute) }} aria-hidden />
          )}
          {layoutDay(bookings, firstMinute).map(({ booking, top, height, lane, lanes }) => (
            <div
              key={booking.booking_id}
              className="cal-slot"
              style={{
                top: pct(top),
                height: pct(height),
                left: `${(lane / lanes) * 100}%`,
                width: `${100 / lanes}%`,
              }}
            >
              <GridBlock booking={booking} today={today} onShow={onShow} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

/** Under this many minutes a pet's part of the booking has room for one line. */
const ONE_LINE_MINUTES = 40

/** A booking in the week: a line as long as each groom takes, the words beside it. */
function GridBlock({
  booking,
  today,
  onShow,
}: {
  booking: Booking
  today: string
  onShow: (booking: Booking) => void
}) {
  const state = stateOf(booking, today)
  const label = state === 'done' ? '' : stateLabel(booking, today)
  return (
    <button
      type="button"
      className={`cal-block ${tintOf(booking, today)}`}
      onClick={(e) => {
        e.stopPropagation()
        onShow(booking)
      }}
    >
      {booking.pets.map((p, i) => {
        const short = p.minutes < ONE_LINE_MINUTES
        const done = p.visit_id !== null
        return (
          <span
            key={p.pet_id}
            className={`cal-part${short ? ' is-short' : ''}${done ? ' is-groomed' : ''}`}
            style={{ flexGrow: p.minutes }}
          >
            <span className="cal-part-name">
              <span className="cal-part-pet">{p.name}</span>
              {done && <IconCheck size={13} />}
              <BookingMarks booking={booking} pet={p} />
            </span>
            <span className="cal-part-line">
              {short
                ? p.start_time
                : `${p.start_time}–${toTime(toMinutes(p.start_time) + p.minutes)}`}
            </span>
            {!short && i === 0 && label !== '' && (
              <span className="cal-part-line cal-part-state">{label}</span>
            )}
            {!short && i === 0 && booking.away && (
              <span className="cal-part-line">{placeLabel(booking)}</span>
            )}
            {!short && p.service_name !== null && (
              <span className="cal-part-line">{p.service_name}</span>
            )}
          </span>
        )
      })}
    </button>
  )
}
