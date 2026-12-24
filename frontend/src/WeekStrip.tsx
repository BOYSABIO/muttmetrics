import type { Booking } from './api'
import { tintOf } from './calendarModel'
import { formatShortDate, formatWeekday, parseISODate } from './dates'

export type CalendarDay = { iso: string; bookings: Booking[] }

/**
 * Seven days in one line, like the top of any phone calendar: a bar for every
 * booking, so a full day looks full. Tap a day to see it.
 */
export function WeekStrip({
  days,
  today,
  selected,
  onPick,
}: {
  days: CalendarDay[]
  today: string
  /** Marked as the one shown below; null when all of them are. */
  selected: string | null
  onPick: (day: string) => void
}) {
  return (
    <div className="cal-strip" role="group" aria-label="Days">
      {days.map(({ iso, bookings }) => {
        const on = bookings.filter((b) => b.status === 'booked')
        const pets = on.reduce((sum, b) => sum + b.pets.length, 0)
        return (
          <button
            key={iso}
            type="button"
            className={`cal-strip-day${iso === today ? ' is-today' : ''}${iso < today ? ' is-past' : ''}`}
            aria-pressed={selected === null ? undefined : iso === selected}
            aria-label={`${formatWeekday(iso)} ${formatShortDate(iso)}, ${
              pets === 0 ? 'nothing booked' : `${pets} ${pets === 1 ? 'groom' : 'grooms'}`
            }`}
            onClick={() => onPick(iso)}
          >
            <span className="cal-strip-name">{formatWeekday(iso)}</span>
            <span className="cal-num">{parseISODate(iso).getDate()}</span>
            <span className="cal-strip-bars" aria-hidden>
              {on.slice(0, 4).map((b) => (
                <span key={b.booking_id} className={tintOf(b, today)} />
              ))}
            </span>
          </button>
        )
      })}
    </div>
  )
}
