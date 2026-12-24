import { useEffect, useState } from 'react'
import {
  errorMessage,
  setBookingStatus,
  type Booking,
  type BookingPet,
  type BookingStatus,
} from './api'
import { BookingForm } from './BookingForm'
import { BookingSheet } from './BookingSheet'
import { petNames, savedLine } from './calendarModel'
import type { VisitStart } from './Capture'
import { Toast } from './ui'

/**
 * A booking on top of the page it was tapped on, the calendar or Home: its
 * details, and the form to change it or make a new one.
 */
export function BookingDialog({
  booking,
  day,
  start = null,
  onClose,
  onChanged,
  onStartVisit,
  onOpenPet,
  onOpenOwner,
}: {
  /** Null for a new one, on `day` at `start`. */
  booking: Booking | null
  day: string
  start?: string | null
  onClose: () => void
  /** Saved, called off or deleted: what to say, and the booking when it was saved. */
  onChanged: (message: string, saved?: Booking) => void
  onStartVisit: (start: VisitStart) => void
  onOpenPet: (petId: number) => void
  onOpenOwner: (ownerId: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  // Nothing typed in an opened booking, so a tap beside it or Escape closes it.
  const reading = booking !== null && !editing

  useEffect(() => {
    // Nothing behind a dialog scrolls.
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = before
    }
  }, [])

  useEffect(() => {
    if (!reading) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [reading, onClose])

  async function changeStatus(of: Booking, status: BookingStatus): Promise<void> {
    setBusy(true)
    try {
      await setBookingStatus(of.booking_id, status)
      const names = petNames(of.pets)
      onChanged(
        status === 'booked'
          ? `Saved: ${names} is back on`
          : `Saved: ${names}, ${status === 'cancelled' ? 'cancelled' : "didn't show up"}`,
      )
    } catch (error) {
      console.error(error)
      setMessage(errorMessage(error))
      setBusy(false)
    }
  }

  function startVisit(of: Booking, pet: BookingPet): void {
    onStartVisit({
      pet: {
        pet_id: pet.pet_id,
        owner_id: of.owner_id,
        pet_name: pet.name,
        owner_name: of.owner_name,
        species: pet.species,
      },
      day: of.day,
      serviceId: pet.service_id === null ? undefined : String(pet.service_id),
    })
  }

  return (
    <div
      className="books-sheet-backdrop books-dialog-backdrop"
      onClick={() => {
        if (reading) onClose()
      }}
    >
      <div
        className={`books-sheet books-dialog booking-dialog booking-dialog-${reading ? 'booking' : 'edit'}`}
        role="dialog"
        aria-modal="true"
        aria-label={booking === null ? 'New booking' : 'Booking'}
        onClick={(e) => e.stopPropagation()}
      >
        {booking !== null && !editing ? (
          <>
            <Toast message={message} onClear={() => setMessage('')} />
            <BookingSheet
              booking={booking}
              busy={busy}
              onStart={(pet) => startVisit(booking, pet)}
              onOpenPet={onOpenPet}
              onOpenOwner={onOpenOwner}
              onEdit={() => setEditing(true)}
              onStatus={(status) => void changeStatus(booking, status)}
              onClose={onClose}
            />
          </>
        ) : (
          <BookingForm
            booking={booking}
            day={booking?.day ?? day}
            start={booking === null ? start : null}
            onClose={() => (booking === null ? onClose() : setEditing(false))}
            onDeleted={() => onChanged('Deleted')}
            onSaved={(saved) => onChanged(savedLine(saved), saved)}
          />
        )}
      </div>
    </div>
  )
}
