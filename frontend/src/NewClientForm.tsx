import { useEffect, useState } from 'react'
import {
  createOwner,
  createPet,
  errorMessage,
  OwnerNameConflictError,
  searchOwners,
  type CreatedOwner,
  type CreatedPet,
  type OwnerConflictCandidate,
  type OwnerSearchItem,
  type Species,
} from './api'
import { SpeciesChips } from './SpeciesChips'

/** What the form made: the owner (new or found) and the pets, in the order typed. */
export type NewClient = { owner: CreatedOwner; pets: CreatedPet[]; note: string }

/** One pet on the New client form. `key` keeps its row steady while others go. */
type NewPet = { key: number; name: string; species: Species }

const blankPet = (key: number): NewPet => ({ key, name: '', species: 'dog' })

/**
 * A new client with all their pets, or new pets for a client who's already in.
 * The same form wherever a client first turns up: New visit and a new booking.
 */
export function NewClientForm({
  busy,
  setBusy,
  setMessage,
  onBack,
  onCreated,
  continueLabel,
}: {
  busy: boolean
  setBusy: (busy: boolean) => void
  setMessage: (message: string) => void
  onBack: () => void
  onCreated: (client: NewClient) => void
  /** What comes next, e.g. "Continue to visit". */
  continueLabel: string
}) {
  const [ownerName, setOwnerName] = useState('')
  const [ownerPhone, setOwnerPhone] = useState('')
  const [newPets, setNewPets] = useState<NewPet[]>([blankPet(0)])
  // Owner created by a "new client" attempt whose dog step failed. A retry with
  // the same owner name reuses it instead of creating the owner again.
  const [pendingOwner, setPendingOwner] = useState<
    (CreatedOwner & { typed: string }) | null
  >(null)
  // Picked from GET /owners search — skip POST /owners (#191).
  const [pickedOwner, setPickedOwner] = useState<OwnerSearchItem | null>(null)
  // Live owner search hits while typing a new-client name.
  const [ownerHits, setOwnerHits] = useState<OwnerSearchItem[]>([])
  // 409 candidates when create would silently merge (#187).
  const [nameConflicts, setNameConflicts] = useState<OwnerConflictCandidate[]>(
    [],
  )

  // Debounced owner search (#191).
  // Do not clear hits synchronously in the effect (react-hooks/set-state-in-effect);
  // hide stale rows via ownerHitsVisible below.
  useEffect(() => {
    if (pickedOwner !== null) {
      return
    }
    const q = ownerName.trim()
    if (q.length < 2) {
      return
    }
    let cancelled = false
    const handle = window.setTimeout(() => {
      void (async () => {
        try {
          const hits = await searchOwners(q)
          if (!cancelled) {
            setOwnerHits(hits)
          }
        } catch (error) {
          console.error(error)
        }
      })()
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [ownerName, pickedOwner])

  function pickExistingOwner(hit: OwnerSearchItem | OwnerConflictCandidate): void {
    setPickedOwner({
      owner_id: hit.owner_id,
      name: hit.name,
      phone: hit.phone,
      pet_count: 'pet_count' in hit ? hit.pet_count : 0,
    })
    setOwnerName(hit.name)
    setOwnerPhone(hit.phone ?? '')
    setOwnerHits([])
    setNameConflicts([])
    setPendingOwner(null)
    setMessage('')
  }

  function clearPickedOwner(): void {
    setPickedOwner(null)
    setOwnerPhone('')
    setNameConflicts([])
    setMessage('')
  }

  function changeNewPet(key: number, change: Partial<NewPet>): void {
    setNewPets((all) => all.map((p) => (p.key === key ? { ...p, ...change } : p)))
  }

  async function submit() {
    if (busy) {
      return
    }
    const ownerTyped = ownerName.trim()
    // A row left empty was one tap too many, not a mistake to fix.
    const pets = newPets
      .map((p) => ({ ...p, name: p.name.trim() }))
      .filter((p) => p.name !== '')
    if (ownerTyped === '' || pets.length === 0) {
      setMessage('Enter both an owner name and a pet name.')
      return
    }
    // The server would take the second one for the first, and one would go missing.
    const names = pets.map((p) => `${p.species} ${p.name.toLowerCase()}`)
    if (new Set(names).size < names.length) {
      setMessage('Two pets have the same name. Add something to tell them apart.')
      return
    }

    setBusy(true)
    setMessage('')
    setNameConflicts([])
    try {
      let owner: CreatedOwner
      let ownerNote = ''

      if (pickedOwner !== null) {
        // Already a client — only add the dog (#191).
        owner = {
          owner_id: pickedOwner.owner_id,
          name: pickedOwner.name,
          phone: pickedOwner.phone,
        }
        ownerNote = 'existing owner'
      } else if (pendingOwner !== null && pendingOwner.typed === ownerTyped) {
        // Owner already exists from the last attempt: only the dog is left.
        owner = pendingOwner
        ownerNote = 'existing owner'
      } else {
        const result = await createOwner(ownerTyped, ownerPhone)
        owner = result.owner
        setPendingOwner({ ...owner, typed: ownerTyped })
        ownerNote = result.created ? 'new owner' : 'existing owner (matched phone)'
      }

      // One by one, in the order typed. Safe to try again after a failure:
      // a pet that already exists is reused, not doubled.
      const created: CreatedPet[] = []
      for (const pet of pets) {
        created.push(await createPet(owner.owner_id, pet.name, pet.species))
      }
      onCreated({ owner, pets: created, note: ownerNote })
    } catch (error) {
      if (error instanceof OwnerNameConflictError) {
        setNameConflicts(error.candidates)
        setMessage(
          'That name is already a client. Pick one below, or add a phone to create another.',
        )
      } else {
        setMessage(`Could not create client: ${errorMessage(error)}`)
      }
      console.error(error)
    } finally {
      setBusy(false)
    }
  }

  const ownerHitsVisible = pickedOwner === null && ownerName.trim().length >= 2 ? ownerHits : []

  return (
    <>
      {pickedOwner === null && (
        <p className="step-meta">
          Already a client? Pick them from the list that shows as you type.
        </p>
      )}
      <div className="rows">
        <div className="field">
          <label htmlFor="owner_name">Owner name</label>
          <input
            id="owner_name"
            type="text"
            value={ownerName}
            onChange={(e) => {
              const next = e.target.value
              setOwnerName(next)
              if (
                pickedOwner !== null &&
                next.trim().toLowerCase() !== pickedOwner.name.toLowerCase()
              ) {
                clearPickedOwner()
              }
              setNameConflicts([])
            }}
            disabled={busy}
            autoComplete="off"
          />
        </div>

        {pickedOwner !== null && (
          <p className="step-meta">
            Already a client
            {pickedOwner.pet_count > 0
              ? `, with ${pickedOwner.pet_count} pet${pickedOwner.pet_count === 1 ? '' : 's'}`
              : ''}
            .{' '}
            <button
              type="button"
              className="linkish"
              disabled={busy}
              onClick={clearPickedOwner}
            >
              Clear
            </button>
          </p>
        )}

        {pickedOwner === null && (
          <div className="field">
            <label htmlFor="owner_phone">Phone</label>
            <input
              id="owner_phone"
              type="tel"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              disabled={busy}
              autoComplete="off"
              placeholder="optional"
            />
            {nameConflicts.length > 0 && (
              <p className="field-note">
                Someone else with the same name? A phone number tells them apart.
              </p>
            )}
          </div>
        )}
      </div>

      {ownerHitsVisible.length > 0 && (
        <ul className="dir-card-list list-panel">
          {ownerHitsVisible.map((hit) => (
            <li key={hit.owner_id}>
              <button
                type="button"
                className="dir-card"
                disabled={busy}
                onClick={() => pickExistingOwner(hit)}
              >
                <div className="dir-card-body">
                  <span className="dir-card-title">{hit.name}</span>
                  <span className="dir-card-meta">
                    {hit.phone ?? 'No phone'}
                    {hit.pet_count > 0
                      ? ` · ${hit.pet_count} pet${hit.pet_count === 1 ? '' : 's'}`
                      : ''}
                  </span>
                </div>
                <span className="dir-card-action">Use</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {nameConflicts.length > 0 && (
        <>
          <p className="step-meta">Did you mean…?</p>
          <ul className="dir-card-list list-panel">
            {nameConflicts.map((c) => (
              <li key={c.owner_id}>
                <button
                  type="button"
                  className="dir-card"
                  disabled={busy}
                  onClick={() => pickExistingOwner(c)}
                >
                  <div className="dir-card-body">
                    <span className="dir-card-title">{c.name}</span>
                    <span className="dir-card-meta">
                      {c.phone ?? 'No phone'}
                    </span>
                  </div>
                  <span className="dir-card-action">Use</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {newPets.map((pet, i) => {
        const nth = newPets.length > 1 ? ` ${i + 1}` : ''
        return (
          <div className="rows" key={pet.key}>
            <SpeciesChips
              name={`new_pet_species_${pet.key}`}
              value={pet.species}
              onChange={(species) => changeNewPet(pet.key, { species })}
              disabled={busy}
            />
            <div className="field">
              <label htmlFor={i === 0 ? 'pet_name' : `pet_name_${pet.key}`}>
                Pet name{nth}
              </label>
              <input
                id={i === 0 ? 'pet_name' : `pet_name_${pet.key}`}
                type="text"
                value={pet.name}
                onChange={(e) => changeNewPet(pet.key, { name: e.target.value })}
                disabled={busy}
                autoComplete="off"
                autoFocus={i > 0}
              />
            </div>
          </div>
        )
      })}
      <div className="new-pets-actions">
        <button
          type="button"
          className="linkish"
          disabled={busy}
          onClick={() =>
            setNewPets((all) => [...all, blankPet(Math.max(...all.map((p) => p.key)) + 1)])
          }
        >
          + Another pet
        </button>
        {newPets.length > 1 && (
          <button
            type="button"
            className="linkish"
            disabled={busy}
            onClick={() => setNewPets((all) => all.slice(0, -1))}
          >
            Remove pet {newPets.length}
          </button>
        )}
      </div>
      <div className="actions action-bar">
        <button
          type="button"
          className="step-back"
          disabled={busy}
          onClick={onBack}
        >
          ← Back
        </button>
        <button
          type="button"
          className={busy ? 'primary btn-busy' : 'primary'}
          aria-busy={busy}
          onClick={() => void submit()}
          disabled={busy}
        >
          {pickedOwner === null
            ? continueLabel
            : newPets.length > 1
              ? 'Add pets & continue'
              : 'Add pet & continue'}
        </button>
      </div>
    </>
  )
}
