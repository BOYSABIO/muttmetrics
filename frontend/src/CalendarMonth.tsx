import { AddBooking } from './AddBooking'
import type { Booking } from './api'
import { BookingCard } from './BookingBlock'
import {
  bookedMinutes,
  daySummary,
  formatLength,
  petNames,
  petsWithNote,
  placeLabel,
  stateLabel,
  stateOf,
  tintOf,
} from './calendarModel'
import { formatDayTitle, formatShortDate, formatWeekday, parseISODate } from './dates'
import { NextTimeMark } from './NextTime'
import { IconCheck } from './ui'
import { useSwipe } from './useSwipe'
import { StripDay, type CalendarDay } from './WeekStrip'

/** A day with more than this many bookings shows one less, and how many more. */
const MAX_ROWS = 4

type MonthProps = {
  /** Whole weeks, so also the last days of the month before and the first after. */
  days: CalendarDay[]
  /** "2026-12": which of them are this month's. */
  month: string
  today: string
  onAdd: (day: string, start: string | null) => void
  onShow: (booking: Booking) => void
}

function Weekdays({ days }: { days: CalendarDay[] }) {
  return (
    <>
      {days.slice(0, 7).map(({ iso }) => (
        <span key={iso} className="cal-month-weekday" aria-hidden>
          {formatWeekday(iso)}
        </span>
      ))}
    </>
  )
}

/** Computer: a tile per day with its bookings as small blocks. */
export function MonthGrid({
  days,
  month,
  today,
  onAdd,
  onShow,
  onWeek,
}: MonthProps & { onWeek: (day: string) => void }) {
  return (
    <div className="cal-month">
      <Weekdays days={days} />
      {days.map(({ iso, bookings }) => {
        const shown =
          bookings.length > MAX_ROWS ? bookings.slice(0, MAX_ROWS - 1) : bookings
        const more = bookings.length - shown.length
        const minutes = bookedMinutes(bookings)
        return (
          // The ＋ on the tile does the same for a keyboard.
          <div
            key={iso}
            data-day={iso}
            className={`cal-tile${iso === today ? ' is-today' : ''}${iso < today ? ' is-past' : ''}${
              iso.startsWith(month) ? '' : ' is-out'
            }`}
            onClick={() => onAdd(iso, null)}
          >
            <div className="cal-tile-head">
              <button
                type="button"
                className="cal-tile-day"
                aria-label={`${formatWeekday(iso)} ${formatShortDate(iso)}: show the week`}
                title="Show the week"
                onClick={(e) => {
                  e.stopPropagation()
                  onWeek(iso)
                }}
              >
                <span className="cal-num">{parseISODate(iso).getDate()}</span>
              </button>
              {minutes > 0 && <span className="cal-tile-sum">{formatLength(minutes)}</span>}
              <AddBooking day={iso} onAdd={(day) => onAdd(day, null)} />
            </div>
            {shown.map((b) => (
              <Chip key={b.booking_id} booking={b} today={today} onShow={onShow} />
            ))}
            {more > 0 && (
              <button
                type="button"
                className="cal-tile-more"
                onClick={(e) => {
                  e.stopPropagation()
                  onWeek(iso)
                }}
              >
                +{more} more
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** A booking on one line: when and who. Where it is, the colour says; the room is for the name. */
function Chip({
  booking,
  today,
  onShow,
}: {
  booking: Booking
  today: string
  onShow: (booking: Booking) => void
}) {
  const words = [stateLabel(booking, today), placeLabel(booking)].filter(Boolean).join(' · ')
  const note = petsWithNote(booking)[0]?.next_time_note ?? null
  const names = petNames(booking.pets)
  return (
    <button
      type="button"
      className={`cal-chip ${tintOf(booking, today)}`}
      title={[booking.start_time, names, words].filter(Boolean).join(' · ')}
      onClick={(e) => {
        e.stopPropagation()
        onShow(booking)
      }}
    >
      <span className="cal-chip-time">{booking.start_time}</span>
      <span className="cal-chip-name">{names}</span>
      {words !== '' && <span className="visually-hidden">{words}</span>}
      {stateOf(booking, today) === 'done' && <IconCheck size={12} />}
      <NextTimeMark note={note} />
    </button>
  )
}

/** Phone: the month as numbers with dots, and the picked day's grooms under it. */
export function MonthList({
  days,
  month,
  today,
  picked,
  onPick,
  onAdd,
  onShow,
  onStep,
}: MonthProps & {
  picked: string
  onPick: (day: string) => void
  onStep: (months: number) => void
}) {
  const swipe = useSwipe(onStep)
  const day = days.find((d) => d.iso === picked) ?? days[0]
  return (
    <div className="cal-phone" {...swipe}>
      <div className="cal-month-days" role="group" aria-label="Days">
        <Weekdays days={days} />
        {days.map((d) => (
          <StripDay
            key={d.iso}
            day={d}
            today={today}
            pressed={d.iso === day.iso}
            out={!d.iso.startsWith(month)}
            onPick={onPick}
          />
        ))}
      </div>
      <section className="cal-month-picked" aria-label={formatDayTitle(day.iso)}>
        <header>
          <div>
            <h2>{formatDayTitle(day.iso)}</h2>
            <p className="step-meta">{daySummary(day.bookings) || 'Nothing booked'}</p>
          </div>
          <AddBooking day={day.iso} onAdd={(iso) => onAdd(iso, null)} />
        </header>
        {day.bookings.map((b) => (
          <BookingCard key={b.booking_id} booking={b} today={today} onOpen={onShow} />
        ))}
      </section>
    </div>
  )
}
