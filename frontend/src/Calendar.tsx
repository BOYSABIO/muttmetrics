import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react'
import { errorMessage, fetchBookings, type Booking } from './api'
import { BookingCard, BookingMarks } from './BookingBlock'
import { BookingDialog } from './BookingDialog'
import './calendar.css'
import {
  formatLength,
  hoursShown,
  layoutDay,
  placeLabel,
  stateLabel,
  stateOf,
  tintOf,
  toMinutes,
  toTime,
} from './calendarModel'
import type { VisitStart } from './Capture'
import {
  addDays,
  formatShortDate,
  formatWeekday,
  formatWeekRange,
  mondayOf,
  parseISODate,
  todayISODate,
  toISODate,
} from './dates'
import { reducedMotion, withTransition } from './motion'
import { RangeStepper } from './PeriodPicker'
import { IconCheck, IconPlus, ListSkeleton, Toast } from './ui'
import { useWide } from './useWide'
import { WeekStrip, type CalendarDay } from './WeekStrip'

type Panel =
  | { name: 'booking'; id: number }
  | { name: 'new'; day: string; start: string | null }

/** A tap in the week starts on a quarter past, half, … */
const SNAP_MINUTES = 15

/**
 * The groomer's week (ADR-005): what's booked, where, and what to remember.
 * A computer shows the week as columns with hours; a phone one day under the
 * other. He fills it in himself; a groom closes its booking when it's saved.
 */
export function Calendar({
  weekStart,
  onWeek,
  addNew,
  onStartVisit,
  onOpenPet,
  onOpenOwner,
}: {
  /** Monday, kept by the app so coming back from a pet finds the same week. */
  weekStart: string
  onWeek: (monday: string) => void
  /** Open with a new booking (＋ New → Booking); a new key asks again. */
  addNew: number | null
  onStartVisit: (start: VisitStart) => void
  onOpenPet: (petId: number) => void
  onOpenOwner: (ownerId: number) => void
}) {
  const wide = useWide()
  const today = todayISODate()
  const thisWeek = toISODate(mondayOf(parseISODate(today)))
  const weekEnd = toISODate(addDays(parseISODate(weekStart), 6))
  const [data, setData] = useState<{ week: string; bookings: Booking[] } | null>(null)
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
      const bookings = await fetchBookings(weekStart, weekEnd)
      setData({ week: weekStart, bookings })
      setFailed(false)
    } catch (error) {
      console.error(error)
      setFailed(true)
      setMessage(errorMessage(error))
    }
  }, [weekStart, weekEnd])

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
    () => (data !== null && data.week === weekStart ? data.bookings : null),
    [data, weekStart],
  )
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const iso = toISODate(addDays(parseISODate(weekStart), i))
        return { iso, bookings: (bookings ?? []).filter((b) => b.day === iso) }
      }),
    [bookings, weekStart],
  )
  const open =
    panel?.name === 'booking'
      ? ((bookings ?? []).find((b) => b.booking_id === panel.id) ?? null)
      : null

  function go(monday: string): void {
    withTransition(() => onWeek(monday), monday > weekStart ? 'forward' : 'back')
  }

  function step(weeks: number): void {
    go(toISODate(addDays(parseISODate(weekStart), weeks * 7)))
  }

  const add = (day: string, at: string | null): void =>
    setPanel({ name: 'new', day, start: at })
  const show = (b: Booking): void => setPanel({ name: 'booking', id: b.booking_id })

  return (
    <section className="calendar" aria-label="Calendar">
      <header className="app-header this-week-header">
        <div className="this-week-title-row">
          <h1>Calendar</h1>
          <div className="week-nav calendar-nav" role="group" aria-label="Week">
            <RangeStepper
              range={formatWeekRange(weekStart, weekEnd)}
              unit="week"
              onPrev={() => step(-1)}
              onNext={() => step(1)}
            />
          </div>
        </div>
        <div className="this-week-meta-row">
          {weekStart !== thisWeek && (
            <button type="button" className="week-nav-today" onClick={() => go(thisWeek)}>
              Back to this week
            </button>
          )}
        </div>
      </header>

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
          <ListSkeleton rows={6} label="Loading the week…" />
        )
      ) : wide ? (
        <WeekGrid days={days} today={today} onAdd={add} onShow={show} />
      ) : (
        <WeekList key={weekStart} days={days} today={today} onAdd={add} onShow={show} onStep={step} />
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
            // Show where it went, also when that's another week.
            const monday =
              saved === undefined ? weekStart : toISODate(mondayOf(parseISODate(saved.day)))
            if (monday === weekStart) void load()
            else go(monday)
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

/** "2 grooms · 3 h 15": pets, not bookings, because that's the work. */
function daySummary(bookings: Booking[]): string {
  const on = bookings.filter((b) => b.status === 'booked')
  const pets = on.reduce((sum, b) => sum + b.pets.length, 0)
  if (pets === 0) return ''
  const minutes = on.reduce((sum, b) => sum + b.minutes, 0)
  return `${pets} ${pets === 1 ? 'groom' : 'grooms'} · ${formatLength(minutes)}`
}

function AddButton({ day, onAdd }: { day: string; onAdd: WeekProps['onAdd'] }) {
  return (
    <button
      type="button"
      className="cal-add"
      aria-label={`New booking on ${formatWeekday(day)} ${formatShortDate(day)}`}
      onClick={() => onAdd(day, null)}
    >
      <IconPlus size={16} />
    </button>
  )
}

/** A sideways swipe this long, and mostly sideways, turns the week. */
const SWIPE_PX = 70

/** Phone: the days in one line, then the week as one list, opened at today. */
function WeekList({ days, today, onAdd, onShow, onStep }: WeekProps & { onStep: (w: number) => void }) {
  const list = useRef<HTMLDivElement>(null)
  const from = useRef<{ x: number; y: number } | null>(null)

  function scrollTo(day: string, behavior: ScrollBehavior): void {
    list.current?.querySelector(`[data-day="${day}"]`)?.scrollIntoView({ block: 'start', behavior })
  }
  useEffect(() => {
    // Monday is at the top already: leave the page where it is.
    if (days[0].iso !== today) scrollTo(today, 'auto')
    // Once per week shown (the list is keyed by week).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      ref={list}
      className="cal-phone"
      onTouchStart={(e) => {
        from.current =
          e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
      }}
      onTouchEnd={(e) => {
        const start = from.current
        from.current = null
        if (start === null) return
        const dx = e.changedTouches[0].clientX - start.x
        const dy = e.changedTouches[0].clientY - start.y
        if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > 2 * Math.abs(dy)) onStep(dx < 0 ? 1 : -1)
      }}
    >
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
              <AddButton day={iso} onAdd={onAdd} />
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
          <AddButton day={iso} onAdd={onAdd} />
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
