import { useEffect, useState } from 'react'
import { fetchPetProfile, listBreeds, type BookingPet, type PetProfile } from './api'
import { formatShortDate } from './dates'
import { petFlags, petSummary } from './petVocab'
import { IconNote } from './ui'

/**
 * What the groomer wants to know about one pet before he starts, inside its
 * booking: the note he left himself, who it is, and how the last groom went.
 */
export function BookingPetDetails({
  pet,
  showNote,
  onOpen,
}: {
  pet: BookingPet
  /** The note is about this groom; once it's done, the note is about the next. */
  showNote: boolean
  onOpen: () => void
}) {
  const [state, setState] = useState<{ profile: PetProfile; summary: string[] } | 'failed' | null>(
    null,
  )
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [profile, breeds] = await Promise.all([fetchPetProfile(pet.pet_id), listBreeds()])
        if (!cancelled) setState({ profile, summary: petSummary(profile, breeds) })
      } catch (error) {
        // The booking itself is still there to read and to start.
        console.error(error)
        if (!cancelled) setState('failed')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [pet.pet_id])

  const profile = state !== null && state !== 'failed' ? state.profile : null
  const flags = profile === null ? [] : petFlags(profile).filter((f) => f !== 'Health note')
  const last = profile?.recent_visits[0]
  const facts: [string, string | null][] =
    profile === null
      ? []
      : [
          ['Health', profile.health_notes],
          ['Behaviour', profile.temperament_notes],
          ['Usual cut', profile.usual_cut],
          [
            'Last groom',
            last === undefined
              ? 'None yet'
              : `${formatShortDate(last.visit_date)}, ${last.actual_minutes} min`,
          ],
        ]

  return (
    <div className="booking-details" aria-busy={state === null}>
      {showNote && pet.next_time_note !== null && (
        <div className="booking-note">
          <IconNote size={18} />
          <p>
            <span className="visually-hidden">Note for this groom: </span>
            {pet.next_time_note}
          </p>
        </div>
      )}
      {state === null && <span className="skeleton booking-details-wait" aria-hidden />}
      {state === 'failed' && <p className="step-meta">The details didn&apos;t load.</p>}
      {profile !== null && (
        <>
          <p className="booking-basics">
            {state !== null && state !== 'failed' && state.summary.length > 0
              ? state.summary.join(' · ')
              : 'No basics yet'}
          </p>
          {flags.length > 0 && (
            <ul className="profile-flags" aria-label="Heads-up">
              {flags.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
          <dl className="booking-facts">
            {facts.map(([name, value]) =>
              value === null || value.trim() === '' ? null : (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ),
            )}
          </dl>
        </>
      )}
      <button
        type="button"
        className="linkish booking-open"
        aria-label={`Open ${pet.name}'s profile`}
        onClick={onOpen}
      >
        Open profile
      </button>
    </div>
  )
}
