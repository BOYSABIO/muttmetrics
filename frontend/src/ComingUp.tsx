import { useCallback, useEffect, useState } from 'react'
import { fetchBookings, type Booking } from './api'
import { BookingCard } from './BookingBlock'
import { BookingDialog } from './BookingDialog'
import './calendar.css'
import { petNames, stateOf } from './calendarModel'
import type { VisitStart } from './Capture'
import { addDays, formatWeekday, parseISODate, todayISODate, toISODate } from './dates'
import { IconAlert, Toast } from './ui'
import { WeekStrip, type CalendarDay } from './WeekStrip'

/** How far back a groom that was never logged still gets a reminder. */
const LATE_DAYS = 7

/**
 * Home's small calendar, beside the numbers (under them on a phone): seven
 * days from today in one line, and the picked day's grooms under it. A tap
 * opens the booking right here.
 */
export function ComingUp({
  onCalendar,
  onBook,
  onStartVisit,
  onOpenPet,
  onOpenOwner,
}: {
  onCalendar: () => void
  onBook: () => void
  onStartVisit: (start: VisitStart) => void
  onOpenPet: (petId: number) => void
  onOpenOwner: (ownerId: number) => void
}) {
  const today = todayISODate()
  const [bookings, setBookings] = useState<Booking[] | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [message, setMessage] = useState('')

  const load = useCallback(async (): Promise<void> => {
    try {
      const base = parseISODate(today)
      setBookings(
        await fetchBookings(toISODate(addDays(base, -LATE_DAYS)), toISODate(addDays(base, 6))),
      )
    } catch (error) {
      // Home's numbers don't wait for this; the Calendar tab says what's wrong.
      console.error(error)
    }
  }, [today])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!cancelled) await load()
    })()
    const onLook = (): void => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onLook)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onLook)
    }
  }, [load])

  // Its place is kept while loading, so nothing beside it jumps.
  if (bookings === null) return <section className="tw-card coming-up is-loading" aria-hidden />

  const days: CalendarDay[] = Array.from({ length: 7 }, (_, i) => {
    const iso = toISODate(addDays(parseISODate(today), i))
    return { iso, bookings: bookings.filter((b) => b.day === iso) }
  })
  const late = bookings.filter((b) => stateOf(b, today) === 'late')
  // Today while there's something left to do, else the next day with a groom.
  const next =
    days.find((d) => d.bookings.some((b) => stateOf(b, today) === 'open')) ??
    days.find((d) => d.bookings.length > 0) ??
    days[0]
  const shown = days.find((d) => d.iso === picked) ?? next
  const open = bookings.find((b) => b.booking_id === openId) ?? null

  return (
    <>
      <section className="tw-card coming-up" aria-label="Coming up">
        <header className="tw-card-head">
          <h2 className="tw-label">Coming up</h2>
          <button type="button" className="linkish coming-up-all" onClick={onCalendar}>
            Open calendar
          </button>
        </header>

        <WeekStrip days={days} today={today} selected={shown.iso} onPick={setPicked} />
        {shown.bookings.length === 0 ? (
          <p className="coming-up-none">
            Nothing booked.{' '}
            <button type="button" className="linkish" onClick={onBook}>
              Book a groom
            </button>
          </p>
        ) : (
          <div className="coming-up-list">
            {shown.bookings.map((b) => (
              <BookingCard
                key={b.booking_id}
                booking={b}
                today={today}
                compact
                onOpen={() => setOpenId(b.booking_id)}
              />
            ))}
          </div>
        )}

        {late.length > 0 && (
          <button
            type="button"
            className="coming-up-late"
            onClick={() => setOpenId(late[0].booking_id)}
          >
            <IconAlert size={16} />
            <span>
              {late.length === 1
                ? `${petNames(late[0].pets)}, ${formatWeekday(late[0].day)}: not logged yet`
                : `${late.length} not logged yet, the first on ${formatWeekday(late[0].day)}`}
            </span>
          </button>
        )}
      </section>
      {/* Outside the card: its entrance animation would carry them along. */}
      {open === null && <Toast message={message} onClear={() => setMessage('')} />}
      {open !== null && (
        <BookingDialog
          key={open.booking_id}
          booking={open}
          day={open.day}
          onClose={() => setOpenId(null)}
          onChanged={(line) => {
            setOpenId(null)
            setMessage(line)
            void load()
          }}
          onStartVisit={onStartVisit}
          onOpenPet={onOpenPet}
          onOpenOwner={onOpenOwner}
        />
      )}
    </>
  )
}
