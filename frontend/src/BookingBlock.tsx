import type { Booking, BookingPet } from './api'
import {
  petNames,
  petsWithNote,
  placeLabel,
  serviceNames,
  stateLabel,
  stateOf,
  timeRange,
  tintOf,
} from './calendarModel'
import { NextTimeMark } from './NextTime'
import { IconCheck, IconPin } from './ui'

/**
 * A note for this groom, and that it's not at the salon. The words are a tap
 * away, in the opened booking. With `pet`, only what belongs beside that pet.
 */
export function BookingMarks({ booking, pet }: { booking: Booking; pet?: BookingPet }) {
  const notes = petsWithNote(booking).filter((p) => pet === undefined || p === pet)
  const away = booking.away && (pet === undefined || pet === booking.pets[0])
  if (notes.length === 0 && !away) return null
  return (
    <span className="cal-marks">
      {notes.length > 0 && (
        <NextTimeMark note={notes.map((p) => `${p.name}: ${p.next_time_note}`).join('\n')} />
      )}
      {away && (
        <span className="cal-pin" role="img" aria-label={placeLabel(booking)}>
          <IconPin size={14} />
        </span>
      )}
    </span>
  )
}

/** One booking as a row: the calendar on a phone, and Home. */
export function BookingCard({
  booking,
  today,
  compact = false,
  onOpen,
}: {
  booking: Booking
  today: string
  /** Only who, when and the marks. */
  compact?: boolean
  onOpen: (booking: Booking) => void
}) {
  const state = stateOf(booking, today)
  const label = stateLabel(booking, today)
  const meta = [timeRange(booking), placeLabel(booking), serviceNames(booking)]
    .filter(Boolean)
    .join(' · ')
  return (
    <button
      type="button"
      className={`cal-card${compact ? ' is-compact' : ''} ${tintOf(booking, today)}`}
      onClick={() => onOpen(booking)}
    >
      <span className="cal-card-main">
        <span className="cal-card-name">
          {petNames(booking.pets)} <BookingMarks booking={booking} />
        </span>
        {!compact && <span className="cal-card-meta">{meta}</span>}
      </span>
      <span className="cal-card-side">
        {compact && <span className="cal-card-time">{booking.start_time}</span>}
        {label !== '' && (
          <span className="cal-card-state">
            {state === 'done' && <IconCheck size={13} />} {label}
          </span>
        )}
      </span>
    </button>
  )
}
