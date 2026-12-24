import { useState } from 'react'
import type { Booking, BookingPet, BookingStatus } from './api'
import { BookingPetDetails } from './BookingPetDetails'
import { dayLabel } from './booksModel'
import {
  formatLength,
  petNames,
  petsWithNote,
  placeLabel,
  stateLabel,
  stateOf,
  timeRange,
} from './calendarModel'
import { todayISODate } from './dates'
import { NextTimeMark } from './NextTime'
import { IconCheck, IconPin } from './ui'

/**
 * One booking, opened: who, when and where, then the pet as he needs to know
 * it for this groom. Several pets each get a tab.
 */
export function BookingSheet({
  booking,
  busy,
  onStart,
  onOpenPet,
  onOpenOwner,
  onEdit,
  onStatus,
  onClose,
}: {
  booking: Booking
  busy: boolean
  onStart: (pet: BookingPet) => void
  onOpenPet: (petId: number) => void
  onOpenOwner: (ownerId: number) => void
  onEdit: () => void
  onStatus: (status: BookingStatus) => void
  onClose: () => void
}) {
  const today = todayISODate()
  const state = stateOf(booking, today)
  const label = stateLabel(booking, today)
  const noted = petsWithNote(booking)
  const several = booking.pets.length > 1
  // Opens at the pet that's next.
  const [petId, setPetId] = useState(
    () => (booking.pets.find((p) => p.visit_id === null) ?? booking.pets[0]).pet_id,
  )
  const pet = booking.pets.find((p) => p.pet_id === petId) ?? booking.pets[0]
  // Its day has come: a visit can be started, or logged after the fact.
  const ready = booking.status === 'booked' && booking.day <= today && pet.visit_id === null
  const untouched = booking.pets.every((p) => p.visit_id === null)

  return (
    <>
      <div className="books-sheet-head">
        <div>
          <h2>{petNames(booking.pets)}</h2>
          <p className="booking-owner">
            <button
              type="button"
              className="linkish"
              aria-label={`Open ${booking.owner_name}'s page`}
              onClick={() => onOpenOwner(booking.owner_id)}
            >
              {booking.owner_name}
            </button>
            {booking.owner_phone !== null && (
              <a href={`tel:${booking.owner_phone.replace(/[^+\d]/g, '')}`}>
                {booking.owner_phone}
              </a>
            )}
          </p>
        </div>
        {label !== '' && <span className={`booking-tag booking-tag-${state}`}>{label}</span>}
      </div>

      <p className="booking-when">
        <span>
          <strong>{dayLabel(booking.day, Number(today.slice(0, 4)))}</strong>, {timeRange(booking)}
          <span className="books-muted"> ({formatLength(booking.minutes)})</span>
        </span>
        {booking.away && (
          <span className="booking-where">
            <IconPin size={16} /> {placeLabel(booking)}
          </span>
        )}
      </p>

      <div className="booking-pet-panel">
        {several && (
          <div className="booking-tabs" role="group" aria-label="Pets">
            {booking.pets.map((p) => (
              <button
                key={p.pet_id}
                type="button"
                aria-pressed={p.pet_id === pet.pet_id}
                onClick={() => setPetId(p.pet_id)}
              >
                <span className="booking-tab-name">{p.name}</span>
                {p.visit_id !== null && (
                  <span className="booking-pet-done" role="img" aria-label="Done">
                    <IconCheck size={14} />
                  </span>
                )}
                {noted.includes(p) && <NextTimeMark note={p.next_time_note} />}
              </button>
            ))}
          </div>
        )}
        <p className="booking-plan-line">
          {[
            several ? pet.start_time : null,
            pet.service_name ?? 'No service picked',
            `${pet.minutes} min`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <BookingPetDetails
          key={pet.pet_id}
          pet={pet}
          showNote={noted.includes(pet)}
          onOpen={() => onOpenPet(pet.pet_id)}
        />
      </div>

      {booking.status !== 'booked' ? (
        <button
          type="button"
          className="linkish booking-back-on"
          disabled={busy}
          onClick={() => onStatus('booked')}
        >
          It&apos;s back on
        </button>
      ) : (
        untouched && (
          <p className="booking-off">
            Not happening?
            <button
              type="button"
              className="linkish"
              disabled={busy}
              onClick={() => onStatus('cancelled')}
            >
              Cancelled
            </button>
            {booking.day <= today && (
              <button
                type="button"
                className="linkish"
                disabled={busy}
                onClick={() => onStatus('no_show')}
              >
                Didn&apos;t show up
              </button>
            )}
          </p>
        )
      )}

      <div className="books-form-actions">
        <button type="button" className="ghost" onClick={onClose} disabled={busy}>
          Close
        </button>
        {booking.status === 'booked' && (
          <button type="button" onClick={onEdit} disabled={busy} aria-label="Edit booking">
            Edit
          </button>
        )}
        {ready && (
          <button
            type="button"
            className="primary"
            disabled={busy}
            aria-label={`${booking.day < today ? 'Log the visit' : 'Start visit'}: ${pet.name}`}
            onClick={() => onStart(pet)}
          >
            {booking.day < today ? 'Log visit' : 'Start visit'}
          </button>
        )}
      </div>
    </>
  )
}
