import { useEffect, useMemo, useState } from 'react'
import {
  deleteBooking,
  errorMessage,
  fetchBookingPlaces,
  fetchBookings,
  fetchBookingSuggestion,
  fetchOwnerProfile,
  listServices,
  saveBooking,
  searchPets,
  type Booking,
  type BookingSuggestion,
  type PetSearchItem,
  type ServiceListItem,
  type Species,
} from './api'
import {
  formatLength,
  nextFreeStart,
  overlapping,
  petNames,
  timeRange,
  toMinutes,
  toTime,
} from './calendarModel'
import { FormActions, Segmented } from './MoneyForm'
import { NewClientForm } from './NewClientForm'
import { IconPlus, ListSkeleton, Toast } from './ui'

/** One pet on the form. Ticked = coming. */
type PetLine = {
  petId: number
  name: string
  species: Species
  on: boolean
  serviceId: string
  minutes: string
  /** What the app suggested, saved beside what he made of it. */
  suggestion: BookingSuggestion | null
  /** He typed the minutes himself: a suggestion doesn't replace them. */
  typed: boolean
  /** Already groomed: stays on the booking. */
  done: boolean
}

type Client = { ownerId: number; name: string; pets: PetLine[] }

const blankLine = (pet: { pet_id: number; name: string; species: Species }): PetLine => ({
  petId: pet.pet_id,
  name: pet.name,
  species: pet.species,
  on: true,
  serviceId: '',
  minutes: '',
  suggestion: null,
  typed: false,
  done: false,
})

/** "Usually 95 min (last 3 grooms)": where the filled-in minutes come from. */
function basisLine(s: BookingSuggestion | null): string {
  if (s === null || s.minutes === null) return ''
  if (s.basis === 'history') {
    return s.visits === 1
      ? `Took ${s.minutes} min last time`
      : `Usually ${s.minutes} min (last ${s.visits} grooms)`
  }
  return s.basis === 'breed' ? `About ${s.minutes} min for the breed` : `Normally ${s.minutes} min`
}

/** With the pet's last service and usual minutes filled in, unless he typed his own. */
async function withSuggestion(line: PetLine): Promise<PetLine> {
  if (line.done) return line
  try {
    const s = await fetchBookingSuggestion(
      line.petId,
      line.serviceId === '' ? null : Number(line.serviceId),
    )
    return {
      ...line,
      serviceId: line.serviceId === '' && s.service_id !== null ? String(s.service_id) : line.serviceId,
      minutes: line.typed || s.minutes === null ? line.minutes : String(s.minutes),
      suggestion: s,
    }
  } catch (error) {
    // Only a convenience: he can type the minutes.
    console.error(error)
    return line
  }
}

/**
 * Book a groom, or change one. First who (a client, or a new one), then one
 * screen: the pets, all ticked because they nearly always come together, the
 * day and time, and where.
 */
export function BookingForm({
  booking,
  day: firstDay,
  start: firstStart,
  onSaved,
  onDeleted,
  onClose,
}: {
  /** null = a new one */
  booking: Booking | null
  day: string
  /** The time tapped in the week, if it was one. */
  start: string | null
  onSaved: (saved: Booking) => void
  onDeleted: () => void
  onClose: () => void
}) {
  const [client, setClient] = useState<Client | null>(
    booking === null
      ? null
      : {
          ownerId: booking.owner_id,
          name: booking.owner_name,
          pets: booking.pets.map((p) => ({
            petId: p.pet_id,
            name: p.name,
            species: p.species,
            on: true,
            serviceId: p.service_id === null ? '' : String(p.service_id),
            minutes: String(p.minutes),
            suggestion:
              p.suggested_minutes === null
                ? null
                : { service_id: p.service_id, minutes: p.suggested_minutes, basis: null, visits: 0 },
            typed: true,
            done: p.visit_id !== null,
          })),
        },
  )
  const [adding, setAdding] = useState(false)
  const [day, setDay] = useState(firstDay)
  // '' until he picks a time: then the day decides (see `start`).
  const [typedStart, setTypedStart] = useState(booking?.start_time ?? firstStart ?? '')
  const [away, setAway] = useState(booking?.away ?? false)
  const [place, setPlace] = useState(booking?.place ?? '')
  const [places, setPlaces] = useState<string[]>([])
  const [services, setServices] = useState<Record<Species, ServiceListItem[]>>({ dog: [], cat: [] })
  const [sameDay, setSameDay] = useState<{ day: string; bookings: Booking[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    void (async () => {
      try {
        const [dog, cat, used] = await Promise.all([
          listServices('dog'),
          listServices('cat'),
          fetchBookingPlaces(),
        ])
        setServices({ dog, cat })
        setPlaces(used)
      } catch (error) {
        console.error(error)
        setMessage(errorMessage(error))
      }
    })()
  }, [])

  // What else is on that day: the next free time, and a warning when two overlap.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const bookings = await fetchBookings(day, day)
        if (!cancelled) setSameDay({ day, bookings })
      } catch (error) {
        console.error(error)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [day])

  const others = useMemo(
    () =>
      sameDay !== null && sameDay.day === day
        ? sameDay.bookings.filter((b) => b.booking_id !== booking?.booking_id)
        : [],
    [sameDay, day, booking],
  )
  const start = typedStart !== '' ? typedStart : nextFreeStart(others)

  function changePet(petId: number, change: Partial<PetLine>): void {
    setClient((c) =>
      c === null
        ? c
        : { ...c, pets: c.pets.map((p) => (p.petId === petId ? { ...p, ...change } : p)) },
    )
  }

  async function choose(ownerId: number, name: string, only: number[] | null): Promise<void> {
    setBusy(true)
    setMessage('')
    try {
      const profile = await fetchOwnerProfile(ownerId)
      const lines = profile.pets.map((p) => ({
        ...blankLine(p),
        on: only === null || only.includes(p.pet_id),
      }))
      const pets = await Promise.all(lines.map(withSuggestion))
      setAdding(false)
      setClient({ ownerId, name, pets })
    } catch (error) {
      console.error(error)
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function changeService(line: PetLine, serviceId: string): Promise<void> {
    // Another service takes another time, also when he had typed one.
    const next = { ...line, serviceId, typed: false }
    changePet(line.petId, { serviceId, typed: false })
    if (serviceId === '') return
    const filled = await withSuggestion(next)
    changePet(line.petId, { minutes: filled.minutes, suggestion: filled.suggestion })
  }

  // Editing: the owner's other pets, unticked, in case one more comes along.
  const editedOwner = booking?.owner_id ?? null
  useEffect(() => {
    if (editedOwner === null) return
    let cancelled = false
    void (async () => {
      try {
        const profile = await fetchOwnerProfile(editedOwner)
        if (cancelled) return
        setClient((c) => {
          if (c === null) return c
          const known = new Set(c.pets.map((p) => p.petId))
          const more = profile.pets.filter((p) => !known.has(p.pet_id))
          return { ...c, pets: [...c.pets, ...more.map((p) => ({ ...blankLine(p), on: false }))] }
        })
      } catch (error) {
        console.error(error)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [editedOwner])

  async function toggle(line: PetLine): Promise<void> {
    const on = !line.on
    changePet(line.petId, { on })
    if (!on || line.minutes !== '') return
    const filled = await withSuggestion({ ...line, on })
    changePet(line.petId, filled)
  }

  function groomFirst(petId: number): void {
    setClient((c) => {
      if (c === null) return c
      const first = c.pets.filter((p) => p.petId === petId)
      return { ...c, pets: [...first, ...c.pets.filter((p) => p.petId !== petId)] }
    })
  }

  async function save(): Promise<void> {
    if (client === null || busy) return
    const coming = client.pets.filter((p) => p.on)
    if (coming.length === 0) {
      setMessage('Tick at least one pet.')
      return
    }
    const unclear = coming.find((p) => !(Number(p.minutes) >= 1 && Number(p.minutes) <= 720))
    if (unclear !== undefined) {
      setMessage(`How long for ${unclear.name}? Type the minutes.`)
      return
    }
    setBusy(true)
    setMessage('')
    try {
      onSaved(
        await saveBooking(
          {
            owner_id: client.ownerId,
            day,
            start_time: start,
            away,
            place: away ? place.trim() || null : null,
            pets: coming.map((p) => ({
              pet_id: p.petId,
              service_id: p.serviceId === '' ? null : Number(p.serviceId),
              minutes: Math.round(Number(p.minutes)),
              suggested_minutes: p.suggestion?.minutes ?? null,
            })),
          },
          booking?.booking_id ?? null,
        ),
      )
    } catch (error) {
      console.error(error)
      setMessage(`Not saved: ${errorMessage(error)}`)
      setBusy(false)
    }
  }

  async function remove(): Promise<void> {
    if (booking === null || busy) return
    if (!window.confirm('Delete this booking? If the client called it off, use “Cancelled” instead.')) {
      return
    }
    setBusy(true)
    try {
      await deleteBooking(booking.booking_id)
      onDeleted()
    } catch (error) {
      console.error(error)
      setMessage(errorMessage(error))
      setBusy(false)
    }
  }

  const toast = <Toast message={message} onClear={() => setMessage('')} />

  if (client === null) {
    return (
      <>
        {toast}
        {adding ? (
          <>
            <h2 className="booking-title">New client</h2>
            <NewClientForm
              busy={busy}
              setBusy={setBusy}
              setMessage={setMessage}
              onBack={() => {
                setAdding(false)
                setMessage('')
              }}
              onCreated={({ owner, pets }) =>
                void choose(owner.owner_id, owner.name, pets.map((p) => p.pet_id))
              }
              continueLabel="Continue to booking"
            />
          </>
        ) : (
          <>
            <h2 className="booking-title">New booking</h2>
            <ClientPicker
              busy={busy}
              onPick={(ownerId, name) => void choose(ownerId, name, null)}
              onNew={() => setAdding(true)}
              onError={setMessage}
            />
            <div className="books-form-actions">
              <button type="button" className="ghost" onClick={onClose} disabled={busy}>
                Cancel
              </button>
            </div>
          </>
        )}
      </>
    )
  }

  const coming = client.pets.filter((p) => p.on)
  const total = coming.reduce((sum, p) => sum + (Number(p.minutes) || 0), 0)
  const from = toMinutes(start)
  const clashes = total > 0 ? overlapping(from, total, others, booking?.booking_id ?? null) : []
  const onTheDay = others.filter((b) => b.status === 'booked')

  return (
    <div className="books-form booking-form">
      {toast}
      <h2 className="booking-title">
        {booking === null ? 'New booking' : 'Edit booking'}
        <span className="booking-title-who">
          {client.name}
          {booking === null && (
            <button
              type="button"
              className="linkish"
              disabled={busy}
              onClick={() => setClient(null)}
            >
              Change
            </button>
          )}
        </span>
      </h2>

      {client.pets.map((p) => (
        <div className="rows booking-pet" key={p.petId}>
          {client.pets.length > 1 ? (
            <label className="checkbox-row" htmlFor={`booking_pet_${p.petId}`}>
              <input
                id={`booking_pet_${p.petId}`}
                type="checkbox"
                checked={p.on}
                disabled={busy || p.done}
                onChange={() => void toggle(p)}
              />
              {p.name}
              {p.done && <span className="books-muted"> · done</span>}
            </label>
          ) : (
            <p className="booking-pet-name">{p.name}</p>
          )}
          {p.on && (
            <>
              <div className="field">
                <label htmlFor={`booking_service_${p.petId}`}>Service</label>
                <select
                  id={`booking_service_${p.petId}`}
                  value={p.serviceId}
                  disabled={busy}
                  onChange={(e) => void changeService(p, e.target.value)}
                >
                  <option value="">Select package…</option>
                  {services[p.species].map((s) => (
                    <option key={s.service_id} value={String(s.service_id)}>
                      {s.name_en ?? s.slug ?? `Service ${s.service_id}`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor={`booking_minutes_${p.petId}`}>Minutes</label>
                <input
                  id={`booking_minutes_${p.petId}`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={720}
                  value={p.minutes}
                  disabled={busy}
                  onChange={(e) => changePet(p.petId, { minutes: e.target.value, typed: true })}
                />
                {basisLine(p.suggestion) !== '' && p.suggestion?.basis != null && (
                  <p className="field-note">{basisLine(p.suggestion)}</p>
                )}
              </div>
            </>
          )}
          {p.on && !p.done && coming.length > 1 && coming[0].petId !== p.petId && (
            <p className="booking-pet-first">
              <button
                type="button"
                className="linkish"
                disabled={busy}
                onClick={() => groomFirst(p.petId)}
              >
                Groom {p.name} first
              </button>
            </p>
          )}
        </div>
      ))}

      <div className="rows">
        <div className="field">
          <label htmlFor="booking_day">Day</label>
          <input
            id="booking_day"
            type="date"
            value={day}
            disabled={busy}
            onChange={(e) => e.target.value && setDay(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="booking_start">Start</label>
          <input
            id="booking_start"
            type="time"
            step={300}
            value={start}
            disabled={busy}
            onChange={(e) => e.target.value && setTypedStart(e.target.value)}
          />
        </div>
        {total > 0 && (
          <p className="booking-plan">
            {coming.length > 1 && (
              <>
                {coming
                  .map((p, i) => {
                    const before = coming
                      .slice(0, i)
                      .reduce((sum, q) => sum + (Number(q.minutes) || 0), 0)
                    return `${toTime(from + before)} ${p.name}`
                  })
                  .join(' · ')}
                {' · '}
              </>
            )}
            Ready about {toTime(from + total)} ({formatLength(total)})
          </p>
        )}
      </div>

      {clashes.length > 0 ? (
        <p className="booking-clash" role="alert">
          Overlaps with {clashes.map((b) => `${petNames(b.pets)} (${timeRange(b)})`).join(', ')}.
        </p>
      ) : (
        onTheDay.length > 0 && (
          <p className="step-meta">
            Also that day: {onTheDay.map((b) => `${timeRange(b)} ${petNames(b.pets)}`).join(' · ')}
          </p>
        )
      )}

      <div className="rows">
        <Segmented
          name="booking_where"
          label="Where"
          options={[
            { value: 'salon', label: 'At the salon' },
            { value: 'away', label: 'Somewhere else' },
          ]}
          value={away ? 'away' : 'salon'}
          onChange={(v) => setAway(v === 'away')}
          disabled={busy}
        />
        {away && (
          <div className="field">
            <label htmlFor="booking_place">Place</label>
            <input
              id="booking_place"
              type="text"
              maxLength={200}
              placeholder="optional"
              autoComplete="off"
              value={place}
              disabled={busy}
              onChange={(e) => setPlace(e.target.value)}
            />
          </div>
        )}
        {away && places.length > 0 && (
          <div className="booking-places" role="group" aria-label="Places used before">
            {places.map((name) => (
              <button
                key={name}
                type="button"
                className={name === place.trim() ? 'chip chip-on' : 'chip'}
                aria-pressed={name === place.trim()}
                disabled={busy}
                onClick={() => setPlace(name === place.trim() ? '' : name)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </div>

      {booking !== null && booking.pets.every((p) => p.visit_id === null) && (
        <button
          type="button"
          className="linkish booking-delete"
          disabled={busy}
          onClick={() => void remove()}
        >
          Delete, it was a mistake
        </button>
      )}

      <FormActions
        onCancel={onClose}
        onSave={() => void save()}
        saveLabel={booking === null ? 'Save booking' : 'Save changes'}
        busy={busy}
      />
    </div>
  )
}

type OwnerRow = { ownerId: number; name: string; pets: string[]; text: string }

/** Every client with their pets on one line: he remembers the dog, or the owner. */
function ClientPicker({
  busy,
  onPick,
  onNew,
  onError,
}: {
  busy: boolean
  onPick: (ownerId: number, name: string) => void
  onNew: () => void
  onError: (message: string) => void
}) {
  const [pets, setPets] = useState<PetSearchItem[] | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    void (async () => {
      try {
        setPets(await searchPets(''))
      } catch (error) {
        console.error(error)
        setPets([])
        onError(errorMessage(error))
      }
    })()
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const owners = useMemo(() => {
    const byId = new Map<number, OwnerRow>()
    for (const p of pets ?? []) {
      const row = byId.get(p.owner_id) ?? {
        ownerId: p.owner_id,
        name: p.owner_name,
        pets: [],
        text: p.owner_name.toLowerCase(),
      }
      row.pets.push(p.name)
      row.text += ` ${p.name.toLowerCase()}`
      byId.set(p.owner_id, row)
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [pets])
  const q = query.trim().toLowerCase()
  const found = q === '' ? owners : owners.filter((o) => o.text.includes(q))

  return (
    <div className="booking-pick">
      <div className="search-bar">
        <label className="visually-hidden" htmlFor="booking_search">
          Search pet or owner
        </label>
        <input
          id="booking_search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search pets or owners…"
          autoComplete="off"
          autoFocus
        />
        <button
          type="button"
          className="primary search-bar-new"
          aria-label="New client"
          title="New client"
          onClick={onNew}
          disabled={busy}
        >
          <IconPlus size={22} />
          <span className="search-bar-new-text">New client</span>
        </button>
      </div>
      {pets === null && <ListSkeleton rows={5} label="Loading clients…" />}
      {pets !== null && found.length === 0 && (
        <div className="empty-state pick-none">
          <p className="step-meta">
            {owners.length === 0 ? 'No clients yet.' : `Nobody called “${query.trim()}”.`}
          </p>
          <button type="button" className="primary" onClick={onNew}>
            New client
          </button>
        </div>
      )}
      {found.length > 0 && (
        <ul className="dir-card-list list-panel">
          {found.map((o) => (
            <li key={o.ownerId}>
              <button
                type="button"
                className="dir-card"
                disabled={busy}
                onClick={() => onPick(o.ownerId, o.name)}
              >
                <div className="dir-card-body">
                  <span className="dir-card-title">{petNames(o.pets.map((name) => ({ name })))}</span>
                  <span className="dir-card-meta">{o.name}</span>
                </div>
                <span className="list-panel-go" aria-hidden>
                  →
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
