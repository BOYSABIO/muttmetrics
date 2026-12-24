import { useState } from 'react'
import {
  createPet,
  errorMessage,
  fetchOwnerProfile,
  patchOwner,
  type OwnerProfile,
  type Species,
} from './api'
import { PetAvatar } from './PetAvatar'
import { SpeciesChips } from './SpeciesChips'
import { PageBack } from './PageBack'
import { formatMoney } from './thisWeekModel'
import { Toast } from './ui'
import { okToLeave, useUnsaved } from './unsaved'
import { speciesLabel } from './species'

type OwnerForm = {
  name: string
  phone: string
  email: string
  locale: string
  addressArea: string
  preferredChannel: string
  clientSince: string
  notes: string
}

function formFromProfile(p: OwnerProfile): OwnerForm {
  return {
    name: p.name,
    phone: p.phone ?? '',
    email: p.email ?? '',
    locale: p.locale || 'de',
    addressArea: p.address_area ?? '',
    preferredChannel: p.preferred_channel ?? '',
    clientSince: p.client_since ?? '',
    notes: p.notes ?? '',
  }
}

/** Trimmed text, or null when empty (PATCH clears the field). */
function textOrNull(s: string): string | null {
  const t = s.trim()
  return t === '' ? null : t
}

type OwnerProfileViewProps = {
  profile: OwnerProfile
  onBack: () => void
  onOpenPet: (dogId: number) => void
  /** After a save, so the client list can refresh names. */
  onSaved: () => void
}

/** One owner's profile: read, safe PATCH (#131/#132), their dogs. */
export function OwnerProfileView({
  profile: initial,
  onBack,
  onOpenPet,
  onSaved,
}: OwnerProfileViewProps) {
  const [profile, setProfile] = useState(initial)
  const [form, setForm] = useState(() => formFromProfile(initial))
  const [isBusy, setIsBusy] = useState(false)
  // Which button is working, so only that one shows it.
  const [busyWith, setBusyWith] = useState<'save' | 'pet'>('save')
  const [message, setMessage] = useState('')
  const [addingPet, setAddingPet] = useState(false)
  const [newPetName, setNewPetName] = useState('')
  const [newPetSpecies, setNewPetSpecies] = useState<Species>('dog')

  function set<K extends keyof OwnerForm>(key: K, value: OwnerForm[K]): void {
    setForm((f) => ({ ...f, [key]: value }))
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(formFromProfile(profile))
  useUnsaved(dirty)

  /** Leaving with half-typed changes asks first, like the pet's page. */
  function leaveTo(go: () => void): void {
    if (okToLeave()) go()
  }

  async function save(): Promise<void> {
    if (isBusy) return
    if (form.name.trim() === '') {
      setMessage('Owner name cannot be empty')
      return
    }
    setIsBusy(true)
    setBusyWith('save')
    setMessage('')
    try {
      const updated = await patchOwner(profile.owner_id, {
        name: form.name.trim(),
        phone: textOrNull(form.phone),
        email: textOrNull(form.email),
        locale: textOrNull(form.locale) ?? 'de',
        address_area: textOrNull(form.addressArea),
        preferred_channel: textOrNull(form.preferredChannel),
        client_since: textOrNull(form.clientSince),
        notes: textOrNull(form.notes),
      })
      setProfile(updated)
      setForm(formFromProfile(updated))
      setMessage('Saved')
      onSaved()
    } catch (error) {
      console.error(error)
      setMessage(errorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  async function addPet(): Promise<void> {
    if (isBusy) return
    const name = newPetName.trim()
    if (name === '') {
      setMessage('Pet name is required')
      return
    }
    setIsBusy(true)
    setBusyWith('pet')
    setMessage('')
    try {
      const dog = await createPet(profile.owner_id, name, newPetSpecies)
      const updated = await fetchOwnerProfile(profile.owner_id)
      setProfile(updated)
      setNewPetName('')
      setAddingPet(false)
      setMessage(`Added ${dog.name}`)
      onSaved()
    } catch (error) {
      console.error(error)
      setMessage(errorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <>
      <Toast message={message} onClear={() => setMessage('')} />
      <section className="panel profile-panel">
        <PageBack onClick={() => leaveTo(onBack)} disabled={isBusy} />
        <header className="profile-hero profile-hero-owner">
          <PetAvatar photoId={null} name={profile.name} size="lg" initialFrom="first" />
          <div className="profile-hero-text">
            <h2>{profile.name}</h2>
            <p className="step-meta">
              {profile.visit_count ?? 0} {(profile.visit_count ?? 0) === 1 ? 'visit' : 'visits'}
              {profile.lifetime_value != null
                ? ` · ${formatMoney(Number(profile.lifetime_value))} so far`
                : ''}
            </p>
          </div>
        </header>

        <form
          id="owner-profile-form"
          className="section-grid profile-sections"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
        <div className="profile-block">
          <h3 className="profile-section">Contact</h3>
          <div className="field-stack rows">
            <div className="field">
              <label htmlFor="own_name">Name</label>
              <input
                id="own_name"
                type="text"
                autoComplete="off"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="own_phone">Phone</label>
              <input
                id="own_phone"
                type="tel"
                autoComplete="off"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                placeholder="optional"
              />
            </div>
            <div className="field">
              <label htmlFor="own_email">Email</label>
              <input
                id="own_email"
                type="email"
                autoComplete="off"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                placeholder="optional"
              />
            </div>
          </div>
        </div>

        <div className="profile-block">
          <h3 className="profile-section">Preferences</h3>
          <div className="field-stack rows">
            <div className="field">
              <label htmlFor="own_channel">Contact by</label>
              <input
                id="own_channel"
                type="text"
                value={form.preferredChannel}
                onChange={(e) => set('preferredChannel', e.target.value)}
                placeholder="e.g. WhatsApp"
              />
            </div>
            <div className="field">
              <label htmlFor="own_area">Area</label>
              <input
                id="own_area"
                type="text"
                value={form.addressArea}
                onChange={(e) => set('addressArea', e.target.value)}
                placeholder="optional"
              />
            </div>
            <div className="field">
              <label htmlFor="own_locale">Language</label>
              <select
                id="own_locale"
                value={form.locale}
                onChange={(e) => set('locale', e.target.value)}
              >
                <option value="de">German</option>
                <option value="en">English</option>
                {/* Whatever was typed here before it was a list. */}
                {!['de', 'en'].includes(form.locale) && (
                  <option value={form.locale}>{form.locale}</option>
                )}
              </select>
            </div>
            <div className="field">
              <label htmlFor="own_since">Client since</label>
              <input
                id="own_since"
                type="date"
                value={form.clientSince}
                onChange={(e) => set('clientSince', e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="profile-block">
          <h3 className="profile-section">Notes</h3>
          <div className="field-stack">
            <div className="field">
              <label htmlFor="own_notes" className="visually-hidden">
                Notes
              </label>
              <textarea
                id="own_notes"
                rows={3}
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                placeholder="Anything worth remembering"
              />
            </div>
          </div>
        </div>

        <div className="profile-block">
          <h3 className="profile-section">Pets</h3>
          {profile.pets.length === 0 ? (
            <p className="step-meta">No pets on this owner.</p>
          ) : (
            <ul className="dir-card-list list-panel list-panel-flush">
              {profile.pets.map((d) => (
                <li key={d.pet_id}>
                  <button
                    type="button"
                    className="dir-card"
                    disabled={isBusy}
                    onClick={() => {
                      leaveTo(() => onOpenPet(d.pet_id))
                    }}
                  >
                    <PetAvatar photoId={null} name={d.name} />
                    <div className="dir-card-body">
                      <span className="dir-card-title">{d.name}</span>
                      <span className="dir-card-meta">
                        {speciesLabel(d.species)}
                      </span>
                    </div>
                    <span className="list-panel-go" aria-hidden>
                      →
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {addingPet ? (
            <div className="field-stack profile-add-dog">
              <SpeciesChips
                name="own_new_species"
                value={newPetSpecies}
                onChange={setNewPetSpecies}
                disabled={isBusy}
              />
              <div className="field">
                <label htmlFor="own_new_dog">New pet name</label>
                <input
                  id="own_new_dog"
                  type="text"
                  value={newPetName}
                  onChange={(e) => setNewPetName(e.target.value)}
                  disabled={isBusy}
                  autoFocus
                />
              </div>
              {/* Same order as the action bar: secondary left, primary right. */}
              <div className="actions inline-actions">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setAddingPet(false)
                    setNewPetName('')
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={isBusy && busyWith === 'pet' ? 'primary btn-busy' : 'primary'}
                  disabled={isBusy}
                  onClick={() => void addPet()}
                >
                  Add pet
                </button>
              </div>
            </div>
          ) : (
            <div className="actions profile-add-dog">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setAddingPet(true)
                  setMessage('')
                }}
              >
                Add pet
              </button>
            </div>
          )}
        </div>
        </form>

        {/* Only when there's something to save: it covers the page. */}
        {dirty && (
          <div className="actions action-bar">
            <span className="action-bar-note">Unsaved changes</span>
            <button
              type="submit"
              form="owner-profile-form"
              className={isBusy && busyWith === 'save' ? 'primary btn-busy' : 'primary'}
              aria-busy={isBusy && busyWith === 'save'}
              disabled={isBusy}
            >
              Save changes
            </button>
          </div>
        )}
      </section>
    </>
  )
}
