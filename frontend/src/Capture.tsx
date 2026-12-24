import { useEffect, useMemo, useState } from 'react'
import {
  createPet,
  createOwner,
  createVisit,
  errorMessage,
  fetchMetricsPeriod,
  fetchOwnerProfile,
  fetchPetProfile,
  listAddOns,
  listServices,
  OwnerNameConflictError,
  searchPets,
  searchOwners,
  uploadVisitPhoto,
  type AddOnListItem,
  type CreatedOwner,
  type CreatedPet,
  type NextTime,
  type PetSearchItem,
  type OwnerConflictCandidate,
  type OwnerPetItem,
  type OwnerSearchItem,
  type ServiceListItem,
  type Species,
} from './api'
import {
  addDays,
  formatWeekRange,
  mondayOf,
  parseISODate,
  formatLastVisit,
  todayISODate,
  toISODate,
} from './dates'
import { haptic, withTransition } from './motion'
import { PetAvatar } from './PetAvatar'
import { SaveCelebration, type SavedWeek } from './SaveCelebration'
import { withoutVat } from './thisWeekModel'
import { TimerDial } from './TimerDial'
import { play } from './sound'
import { IconPlus, ListSkeleton, SlowOverlay, Toast } from './ui'
import { SpeciesChips } from './SpeciesChips'
import { speciesLabel } from './species'
import {
  clearDraft,
  resumeMessage,
  saveDraft,
  type DraftVisit,
  type SelectedPet,
  type TimerStatus,
  type VisitStep,
} from './draft'
import { PhotoPicker } from './PhotoPicker'
import { ConditionPicker } from './ConditionPicker'
import { PageBack } from './PageBack'
import { MoneyFields } from './MoneyFields'
import { DateLine } from './MoneyForm'
import { NextTimeCard, NextTimeField, NextTimeMark } from './NextTime'
import { parseMoney, quoteToSave, type Money } from './money'

function floorMinutes(ms: number): number {
  return Math.floor(ms / 60000)
}

type Mode = 'search' | 'new' | 'visit' | 'after_save'

const WIZARD_STEPS = ['Photo', 'Time', 'Details'] as const

/** One pet on the New client form. `key` keeps its row steady while others go. */
type NewPet = { key: number; name: string; species: Species }

const blankPet = (key: number): NewPet => ({ key, name: '', species: 'dog' })

type AfterSaveState = {
  owner_id: number
  owner_name: string
  visit_date: string
  saved_pet_id: number
  saved_pet_name: string
  pets: OwnerPetItem[]
  statusLine: string
  // What the "saved" screen shows back.
  photoNote: string
  serviceName: string | null
  minutes: number
  price: number
  tip: number
  week: SavedWeek | null
  inBooks: number | null
}

/** The dashboard's default daily cap; only passed along, never shown here. */
const BUFFER_MINUTES = 240

/**
 * The revenue of the week a visit landed in, for the "saved" screen: without
 * VAT, like Home (#269). Never throws: the visit is already saved, this is
 * only the reward.
 */
async function loadSavedWeek(visitDate: string): Promise<SavedWeek | null> {
  try {
    const monday = mondayOf(parseISODate(visitDate))
    const start = toISODate(monday)
    const end = toISODate(addDays(monday, 6))
    const data = await fetchMetricsPeriod(start, end, BUFFER_MINUTES)
    return {
      label: start === toISODate(mondayOf(new Date())) ? 'this week' : formatWeekRange(start, end),
      revenue: withoutVat(data.summary.revenue_inc_tip, data.income_vat_rate ?? 19),
      vatRate: data.income_vat_rate ?? 19,
      grooms: data.summary.visit_count,
      allTimeGrooms: data.all_time?.summary.visit_count ?? null,
    }
  } catch (error) {
    console.error(error)
    return null
  }
}

type CaptureProps = {
  /** A saved in-progress visit to resume, if the tab was killed mid-groom. */
  draft: DraftVisit | null
  /** Start straight at the visit wizard for this dog (from Clients). */
  startPet: SelectedPet | null
  /** Leave capture. `message` is shown on the home screen ('' for none). */
  onDone: (message: string) => void
}

/**
 * The capture flow: pick or create a dog, then the 3-step visit wizard
 * (before photo, timer, details). Mounted only while capturing, so every
 * visit starts from fresh state; the draft in localStorage is what survives.
 */
export function Capture({ draft, startPet, onDone }: CaptureProps) {
  const [ownerName, setOwnerName] = useState('')
  const [ownerPhone, setOwnerPhone] = useState('')
  const [newPets, setNewPets] = useState<NewPet[]>([blankPet(0)])
  const [newPetSpecies, setNewPetSpecies] = useState<Species>('dog')
  const [visitDate, setVisitDate] = useState(draft?.visitDate ?? todayISODate())
  const [actualMinutes, setActualMinutes] = useState(draft?.actualMinutes ?? '')
  const [conditionScore, setConditionScore] = useState(draft?.conditionScore ?? '')
  const [surprise, setSurprise] = useState(draft?.surprise ?? '')
  const [nextNote, setNextNote] = useState(draft?.nextNote ?? '')
  // What he wrote to himself after this pet's last groom, with whose it is:
  // the answer for the previous pet must never show on this one.
  const [lastNote, setLastNote] = useState<{ petId: number; next: NextTime | null } | null>(null)
  const [message, setMessage] = useState(() =>
    draft === null ? '' : resumeMessage(draft),
  )
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PetSearchItem[]>([])
  // Apart from `results`, so the list can show its shape while it loads
  // instead of looking empty.
  const [petsLoaded, setPetsLoaded] = useState(false)
  const [mode, setMode] = useState<Mode>(
    draft !== null || startPet !== null ? 'visit' : 'search',
  )
  const [selectedPet, setSelectedPet] = useState<SelectedPet | null>(
    draft?.selectedPet ?? startPet,
  )
  const [visitStep, setVisitStep] = useState<VisitStep>(draft?.visitStep ?? 1)
  const [intakeFile, setIntakeFile] = useState<File | null>(null)
  const [afterFile, setAfterFile] = useState<File | null>(null)
  const [timerStatus, setTimerStatus] = useState<TimerStatus>(
    draft?.timerStatus ?? 'idle',
  )
  const [startedAt, setStartedAt] = useState<number | null>(draft?.startedAt ?? null)
  const [tickNow, setTickNow] = useState(() => Date.now())
  const [services, setServices] = useState<ServiceListItem[]>([])
  const [serviceId, setServiceId] = useState(draft?.serviceId ?? '')
  const [addOns, setAddOns] = useState<AddOnListItem[]>([])
  const [addOnIds, setAddOnIds] = useState<number[]>(draft?.addOnIds ?? [])
  const [finalPrice, setFinalPrice] = useState(draft?.finalPrice ?? '')
  const [tip, setTip] = useState(draft?.tip ?? '')
  const [quotedPrice, setQuotedPrice] = useState(draft?.quotedPrice ?? '')
  // Older drafts have no flag: a quote that differs from the price means it changed.
  const [priceChanged, setPriceChanged] = useState(
    draft?.priceChanged ??
      (draft !== null && draft.quotedPrice !== '' && draft.quotedPrice !== draft.finalPrice),
  )
  const [shavedDown, setShavedDown] = useState(draft?.shavedDown ?? false)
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
  // One in-flight guard for both write flows: a second tap while a request
  // is running creates duplicate visits / owners (#92 phone trial).
  const [isBusy, setIsBusy] = useState(false)
  // After a save: offer another dog from the same owner (#191).
  const [afterSave, setAfterSave] = useState<AfterSaveState | null>(null)
  const [nextPetName, setNextPetName] = useState('')
  const [addingPet, setAddingPet] = useState(false)

  // The three money boxes as one value for MoneyFields (state stays separate
  // so drafts keep their old shape).
  const money: Money = { price: finalPrice, tip, changed: priceChanged, told: quotedPrice }
  function setMoney(next: Money): void {
    setFinalPrice(next.price)
    setTip(next.tip)
    setPriceChanged(next.changed)
    setQuotedPrice(next.told)
  }
  // Price list minimum for the chosen service plus its add-ons (private
  // pricing.json on the box); null where no prices are set.
  const listFrom = useMemo(() => {
    const service = services.find((s) => String(s.service_id) === serviceId)
    if (service?.price_base == null || service.price_base <= 0) return null
    return addOns
      .filter((a) => addOnIds.includes(a.add_on_id))
      .reduce((sum, a) => sum + (a.price_base ?? 0), service.price_base)
  }, [services, serviceId, addOns, addOnIds])

  useEffect(() => {
    // No dog / not in visit wizard -> nothing to persist
    if (selectedPet === null || mode !== 'visit') {
      return
    }

    saveDraft({
      selectedPet,
      visitStep,
      timerStatus,
      startedAt,
      actualMinutes,
      visitDate,
      conditionScore,
      surprise,
      nextNote,
      serviceId,
      addOnIds,
      finalPrice,
      tip,
      quotedPrice,
      priceChanged,
      shavedDown,
      hadIntakeFile: intakeFile !== null,
      hadAfterFile: afterFile !== null,
    })
  }, [
    selectedPet,
    mode,
    visitStep,
    timerStatus,
    startedAt,
    actualMinutes,
    visitDate,
    conditionScore,
    surprise,
    nextNote,
    intakeFile,
    afterFile,
    serviceId,
    addOnIds,
    finalPrice,
    tip,
    quotedPrice,
    priceChanged,
    shavedDown,
  ])

  useEffect(() => {
    if (timerStatus !== 'running') return
  
    const id = window.setInterval(() => {
      setTickNow(Date.now())
    }, 250)
  
    return () => window.clearInterval(id)
  }, [timerStatus])

  // Load the dog list (search mode) and the service catalog once, on open.
  useEffect(() => {
    void (async () => {
      try {
        setResults(await searchPets(''))
      } catch (error) {
        console.error(error)
        setMessage(errorMessage(error))
      } finally {
        setPetsLoaded(true)
      }
    })()
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        setAddOns(await listAddOns())
      } catch (error) {
        console.error(error)
        setMessage('Could not load add-ons - check API / seed')
      }
    })()
  }, [])

  useEffect(() => {
    const species = selectedPet?.species ?? newPetSpecies
    void (async () => {
      try {
        setServices(await listServices(species))
      } catch (error) {
        console.error(error)
        setMessage('Could not load services - check API / seed')
      }
    })()
  }, [selectedPet?.species, newPetSpecies])

  // The note for this groom. Asked for by pet, so it's there however the visit
  // started: the list, the profile, the owner's second pet, a resumed draft.
  const visitPetId = mode === 'visit' ? (selectedPet?.pet_id ?? null) : null
  useEffect(() => {
    if (visitPetId === null) return
    let cancelled = false
    void (async () => {
      try {
        const profile = await fetchPetProfile(visitPetId)
        if (!cancelled) setLastNote({ petId: visitPetId, next: profile.next_time })
      } catch (error) {
        console.error(error)
        // Said out loud: a missing note would look like there is none.
        if (!cancelled) setMessage("Couldn't check for a note from last time.")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [visitPetId])
  const noteForNow =
    lastNote !== null && lastNote.petId === visitPetId ? lastNote.next : null

  // Debounced owner search on the new-client screen (#191).
  // Do not clear hits synchronously in the effect (react-hooks/set-state-in-effect);
  // hide stale rows via ownerHitsVisible below.
  useEffect(() => {
    if (mode !== 'new' || pickedOwner !== null) {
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
  }, [mode, ownerName, pickedOwner])

  function startTimer() {
    const now = Date.now()
    setStartedAt(now)
    setTickNow(now)
    setTimerStatus('running')
    setMessage('')
    haptic(18)
    play('start')
  }

  function stopTimer() {
    if (startedAt === null) return
    const now = Date.now()
    setTickNow(now)
    setTimerStatus('stopped')
    haptic([24, 50, 24])
    play('stop')
    const minutes = floorMinutes(now - startedAt)
    if (minutes < 1) {
      setActualMinutes('')
      setMessage('Under a minute: type the minutes, or reset and start again.')
      return
    }
    setActualMinutes(String(minutes))
    // The minutes field shows the result; no banner needed.
    setMessage('')
  }

  function resetTimer() {
    clearDraft()
    setTimerStatus('idle')
    setStartedAt(null)
    // Updater form: avoid impure Date.now() as a direct setState arg (react-hooks/purity).
    setTickNow(() => Date.now())
    setActualMinutes('')
    // Do not clear `message` here — saveVisit sets a success line then calls
    // resetTimer; wiping it made successful saves look like a no-op.
  }

  function resetVisitDetails() {
    setConditionScore('')
    setSurprise('')
    setNextNote('')
    setServiceId('')
    setAddOnIds([])
    setFinalPrice('')
    setTip('')
    setQuotedPrice('')
    setPriceChanged(false)
    setShavedDown(false)
  }

  function toggleAddOn(id: number) {
    setAddOnIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }


  async function saveVisit() {
    if (selectedPet === null) {
      setMessage('No dog selected - go back and pick one.')
      return
    }
    if (isBusy) {
      return
    }
    if (serviceId.trim() === '' || Number(serviceId) < 1) {
      setMessage('Pick a service package.')
      return
    }
    const price = parseMoney(finalPrice)
    const tipAmount = parseMoney(tip)
    const told = quoteToSave(money)
    if (price === null || Number.isNaN(price)) {
      setMessage('Enter the price for the groom (€), without the tip.')
      return
    }
    if (tipAmount !== null && Number.isNaN(tipAmount)) {
      setMessage('The tip must be a number, or empty if there was none.')
      return
    }
    if (told !== null && Number.isNaN(told)) {
      setMessage('What you told them must be a number.')
      return
    }

    setIsBusy(true)
    // The Save button shows that it's working; a message would only repeat it.
    setMessage('')
    try {
      const visitBody: Record<string, unknown> = {
        owner_id: selectedPet.owner_id,
        pet_id: selectedPet.pet_id,
        visit_date: visitDate,
        actual_minutes: Number(actualMinutes),
        status: 'completed',
        actual_service_id: Number(serviceId),
        booked_service_id: Number(serviceId), // until booking exists: booked = actual
        add_on_ids: addOnIds,
        final_price: price,
        shaved_down: shavedDown,
      }
      if (conditionScore.trim() !== '') {
        visitBody.condition_score = Number(conditionScore)
      }
      if (surprise.trim() !== '') {
        visitBody.what_surprised_me = surprise.trim()
      }
      if (nextNote.trim() !== '') {
        visitBody.next_time_note = nextNote.trim()
      }
      if (tipAmount !== null) {
        visitBody.tip = tipAmount
      }
      if (told !== null) {
        visitBody.quoted_price = told
      }

      const visit = await createVisit(visitBody)
      const savedId = visit.visit_id

      // The visit is saved from here on. Nothing below may claim otherwise
      const photoJobs: Array<[File, 'intake' | 'after']> = []
      if (intakeFile !== null) {
        photoJobs.push([intakeFile, 'intake'])
      }
      if (afterFile !== null) {
        photoJobs.push([afterFile, 'after'])
      }

      let photoNote = ''
      if (photoJobs.length > 0) {
        setMessage(`Visit saved - uploading ${photoJobs.length} photos...`)

        let uploaded = 0
        for (const [file, kind] of photoJobs) {
          try {
            await uploadVisitPhoto(savedId, file, kind)
            uploaded += 1
          } catch (error) {
            // Never rethrow: the visit is already saved and the outer catch
            // would tell the user it was not
            console.error(error)
          }
        }

        photoNote =
          uploaded === photoJobs.length
          ? ` · ${uploaded} photo(s)`
          : ` · only ${uploaded}/${photoJobs.length} photos uploaded - visit is safe`
      }

      clearDraft()
      const statusLine = `Saved ${selectedPet.pet_name} · ${selectedPet.owner_name}${photoNote}`
      try {
        const [profile, week] = await Promise.all([
          fetchOwnerProfile(selectedPet.owner_id),
          loadSavedWeek(visitDate),
        ])
        const service = services.find((s) => String(s.service_id) === serviceId)
        const saved: AfterSaveState = {
          owner_id: selectedPet.owner_id,
          owner_name: selectedPet.owner_name,
          visit_date: visitDate,
          saved_pet_id: selectedPet.pet_id,
          saved_pet_name: selectedPet.pet_name,
          pets: profile.pets,
          statusLine,
          photoNote: photoNote.replace(/^ · /, ''),
          serviceName: service?.name_en ?? service?.slug ?? null,
          minutes: Number(actualMinutes),
          price,
          tip: tipAmount ?? 0,
          week,
          inBooks: visit.income_in_books ?? null,
        }
        // The saved screen's own line is the announcement, so the message is
        // cleared in the same step: there is never a second status on screen.
        withTransition(() => {
          setAfterSave(saved)
          setSelectedPet(null)
          setMode('after_save')
          setNextPetName('')
          setAddingPet(false)
          setMessage('')
        }, 'fade')
      } catch (profileError) {
        // Visit is saved; if the follow-up list fails, still leave with success.
        console.error(profileError)
        onDone(statusLine)
      }
    } catch (error) {
      setMessage(`Not saved: ${errorMessage(error)}. Try again.`)
      console.error(error)
    } finally {
      // Always re-enable, or one failed save locks the screen until a reload.
      setIsBusy(false)
    }
  }

  function beginVisitForOwnerPet(
    dog: { pet_id: number; name: string; species: Species },
    owner: { owner_id: number; name: string },
    keepDate: string,
  ): void {
    withTransition(() => {
      setSelectedPet({
        pet_id: dog.pet_id,
        owner_id: owner.owner_id,
        pet_name: dog.name,
        owner_name: owner.name,
        species: dog.species,
      })
      setVisitDate(keepDate)
      resetVisitDetails()
      setVisitStep(1)
      setIntakeFile(null)
      setAfterFile(null)
      resetTimer()
      setAfterSave(null)
      setNextPetName('')
      setAddingPet(false)
      setMode('visit')
      setMessage(`Next: ${dog.name} · ${owner.name}`)
    }, 'forward')
  }

  async function addPetThenVisitFromAfterSave(): Promise<void> {
    if (afterSave === null || isBusy) return
    const name = nextPetName.trim()
    if (name === '') {
      setMessage('Enter a pet name.')
      return
    }
    setIsBusy(true)
    try {
      const dog = await createPet(afterSave.owner_id, name, newPetSpecies)
      beginVisitForOwnerPet(
        { pet_id: dog.pet_id, name: dog.name, species: dog.species },
        { owner_id: afterSave.owner_id, name: afterSave.owner_name },
        afterSave.visit_date,
      )
    } catch (error) {
      setMessage(errorMessage(error))
      console.error(error)
    } finally {
      setIsBusy(false)
    }
  }

  function exitCapture(): void {
    clearDraft()
    setAfterSave(null)
    onDone('')
  }

  /**
   * Close (top left). Never while a save is running (the draft would be
   * cleared under it), and ask first if the timer is still going: one stray
   * tap would otherwise end a groom.
   */
  function requestExitCapture(): void {
    if (isBusy) return
    if (mode === 'after_save' && afterSave !== null) {
      finishAfterSave()
      return
    }
    if (
      timerStatus === 'running' &&
      !window.confirm('Discard this visit? The timer is still running.')
    ) {
      return
    }
    exitCapture()
  }

  /** Leave the saved screen. It has already said "saved", so home stays quiet. */
  function finishAfterSave(): void {
    setAfterSave(null)
    onDone('')
  }

  /** Move between the wizard's steps; the body slides the way you're going. */
  function goStep(next: VisitStep): void {
    withTransition(() => setVisitStep(next), next > visitStep ? 'forward' : 'back')
  }

  function requestResetTimer(): void {
    if (
      timerStatus === 'running' &&
      !window.confirm('Reset the timer? The time so far will be lost.')
    ) {
      return
    }
    resetTimer()
  }

  function startVisitForPet(dog: SelectedPet): void {
    withTransition(() => {
      setSelectedPet(dog)
      setMode('visit')
      setMessage('')
    }, 'forward')
  }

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

  function openNewClient(): void {
    withTransition(() => {
      setMode('new')
      setMessage('')
      setPickedOwner(null)
      setOwnerHits([])
      setNameConflicts([])
      setOwnerPhone('')
      setPendingOwner(null)
    }, 'forward')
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

  async function continueNewClient() {
    if (isBusy) {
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

    setIsBusy(true)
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
      const [dog, ...others] = created

      withTransition(() => {
        setSelectedPet({
          pet_id: dog.pet_id,
          owner_id: owner.owner_id,
          pet_name: dog.name,
          owner_name: owner.name,
          species: dog.species,
        })
        resetVisitDetails()
        setVisitStep(1)
        setIntakeFile(null)
        setAfterFile(null)
        setVisitDate(todayISODate())
        resetTimer()
        setMode('visit')
        setMessage(
          others.length === 0
            ? `Ready: ${dog.name} · ${owner.name} (${ownerNote})`
            : `Ready: ${dog.name} · ${owner.name}. Next: ${others.map((p) => p.name).join(', ')}`,
        )
        setPendingOwner(null)
        setPickedOwner(null)
        setOwnerHits([])
        setNameConflicts([])
        setOwnerName('')
        setOwnerPhone('')
        setNewPets([blankPet(0)])
      }, 'forward')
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
      setIsBusy(false)
    }
  }


  const elapsedMs =
    startedAt !== null &&
    (timerStatus === 'running' || timerStatus === 'stopped')
      ? tickNow - startedAt
      : 0

  const captureMatches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q === '') return results
    return results.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.owner_name.toLowerCase().includes(q),
    )
  }, [query, results])

  const otherPets =
    afterSave === null ? [] : afterSave.pets.filter((d) => d.pet_id !== afterSave.saved_pet_id)

  const ownerHitsVisible =
    mode === 'new' &&
    pickedOwner === null &&
    ownerName.trim().length >= 2
      ? ownerHits
      : []

  return (
    <>
          <header className="app-header app-header-capture">
            <PageBack label="Close" onClick={requestExitCapture} disabled={isBusy} />
            <h1>
              {mode === 'new'
                ? 'New client'
                : mode === 'after_save'
                  ? 'Saved'
                  : mode === 'visit' && selectedPet !== null
                    ? selectedPet.pet_name
                    : 'New visit'}
            </h1>
          </header>

          <Toast message={message} onClear={() => setMessage('')} />
          <SlowOverlay
            active={isBusy}
            label={mode === 'visit' ? 'Saving the visit' : 'One moment'}
          />

      {mode === 'search' && (
        <section className="panel">
          <p className="step-meta">Who's in the chair?</p>
          <div className="search-bar">
            <label className="visually-hidden" htmlFor="dog_search">
              Search dog or owner
            </label>
            <input
              id="dog_search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search pets or owners…"
              autoComplete="off"
              autoFocus
            />
            {/* Chunky + — not ghost (ghost becomes an underline in the retro theme). */}
            <button
              type="button"
              className="primary search-bar-new"
              aria-label="New client"
              title="New client"
              onClick={openNewClient}
            >
              <IconPlus size={22} />
              <span className="search-bar-new-text">New client</span>
            </button>
          </div>
          {!petsLoaded && <ListSkeleton rows={6} label="Loading pets…" />}
          {petsLoaded && captureMatches.length === 0 && (
            <div className="empty-state pick-none">
              <p className="step-meta">
                {results.length === 0
                  ? 'No clients yet.'
                  : `Nobody called “${query.trim()}”.`}
              </p>
              <button type="button" className="primary" onClick={openNewClient}>
                New client
              </button>
            </div>
          )}
          {captureMatches.length > 0 && (
            <ul className="dir-card-list list-panel pick-list">
              {captureMatches.map((dog) => (
                <li key={dog.pet_id}>
                  <button
                    type="button"
                    className="dir-card"
                    onClick={() => {
                      startVisitForPet({
                        pet_id: dog.pet_id,
                        owner_id: dog.owner_id,
                        pet_name: dog.name,
                        owner_name: dog.owner_name,
                        species: dog.species,
                      })
                    }}
                  >
                    <PetAvatar photoId={dog.avatar_photo_id} name={dog.name} thumb />
                    <div className="dir-card-body">
                      <span className="dir-card-title">
                        {dog.name} <NextTimeMark note={dog.next_time_note} />
                      </span>
                      <span className="dir-card-meta">
                        {speciesLabel(dog.species)} · {dog.owner_name}
                      </span>
                    </div>
                    <span className="client-last">{formatLastVisit(dog.last_visit_date)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {mode === 'new' && (
        <section className="panel capture-narrow">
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
                disabled={isBusy}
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
                  disabled={isBusy}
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
                  disabled={isBusy}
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
                    disabled={isBusy}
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
                      disabled={isBusy}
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
                  disabled={isBusy}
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
                    disabled={isBusy}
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
              disabled={isBusy}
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
                disabled={isBusy}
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
              disabled={isBusy}
              onClick={() => {
                withTransition(() => {
                  setMode('search')
                  setMessage('')
                  setPickedOwner(null)
                  setOwnerHits([])
                  setNameConflicts([])
                  setOwnerPhone('')
                }, 'back')
              }}
            >
              ← Back
            </button>
            <button
              type="button"
              className={isBusy ? 'primary btn-busy' : 'primary'}
              aria-busy={isBusy}
              onClick={() => void continueNewClient()}
              disabled={isBusy}
            >
              {pickedOwner === null
                ? 'Continue to visit'
                : newPets.length > 1
                  ? 'Add pets & continue'
                  : 'Add pet & continue'}
            </button>
          </div>
        </section>
      )}

      {mode === 'after_save' && afterSave !== null && (
        <section className="panel capture-narrow saved-panel">
          <SaveCelebration
            petName={afterSave.saved_pet_name}
            ownerName={afterSave.owner_name}
            photoNote={afterSave.photoNote}
            serviceName={afterSave.serviceName}
            minutes={afterSave.minutes}
            price={afterSave.price}
            tip={afterSave.tip}
            week={afterSave.week}
            inBooks={afterSave.inBooks}
          />

          {/* Secondary: the same owner often brings a second pet. */}
          <div className="saved-next">
            <h2 className="saved-next-title">Another pet from {afterSave.owner_name}?</h2>
            <p className="step-meta">Same date, its own timer.</p>
            {otherPets.length > 0 && (
              <ul className="dir-card-list list-panel">
                {otherPets.map((d) => (
                  <li key={d.pet_id}>
                    <button
                      type="button"
                      className="dir-card"
                      disabled={isBusy}
                      onClick={() =>
                        beginVisitForOwnerPet(
                          d,
                          {
                            owner_id: afterSave.owner_id,
                            name: afterSave.owner_name,
                          },
                          afterSave.visit_date,
                        )
                      }
                    >
                      <PetAvatar photoId={null} name={d.name} />
                      <div className="dir-card-body">
                        <span className="dir-card-title">{d.name}</span>
                        <span className="dir-card-meta">{speciesLabel(d.species)}</span>
                      </div>
                      <span className="dir-card-action">Visit</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!addingPet ? (
              <button
                type="button"
                className="linkish saved-add-toggle"
                disabled={isBusy}
                onClick={() => setAddingPet(true)}
              >
                + Add a pet
              </button>
            ) : (
              <div className="saved-add">
                <SpeciesChips
                  name="next_pet_species"
                  value={newPetSpecies}
                  onChange={setNewPetSpecies}
                  disabled={isBusy}
                />
                <div className="field">
                  <label htmlFor="next_pet_name">Pet name</label>
                  <input
                    id="next_pet_name"
                    type="text"
                    value={nextPetName}
                    onChange={(e) => setNextPetName(e.target.value)}
                    disabled={isBusy}
                    autoFocus
                  />
                </div>
                <button
                  type="button"
                  className={isBusy ? 'btn-busy' : undefined}
                  aria-busy={isBusy}
                  disabled={isBusy || nextPetName.trim() === ''}
                  onClick={() => void addPetThenVisitFromAfterSave()}
                >
                  Add pet &amp; start visit
                </button>
              </div>
            )}
          </div>

          <div className="actions action-bar">
            <button type="button" className="primary" disabled={isBusy} onClick={finishAfterSave}>
              Done
            </button>
          </div>
        </section>
      )}

      {mode === 'visit' && selectedPet !== null && (
        <section className="panel capture-visit capture-narrow">
          <p className="visit-owner">{selectedPet.owner_name}</p>
          <ol className="wizard-steps" aria-label={`Step ${visitStep} of 3`}>
            {WIZARD_STEPS.map((label, i) => {
              const n = i + 1
              return (
                <li
                  key={label}
                  className={n < visitStep ? 'done' : n === visitStep ? 'current' : undefined}
                  aria-current={n === visitStep ? 'step' : undefined}
                >
                  {label}
                </li>
              )
            })}
          </ol>

          {/* The body grows to fill the screen, so the bar below sits at the
              bottom on every step instead of following the content. */}
          <div className="wizard-body">
          {noteForNow !== null && (
            <NextTimeCard note={noteForNow.note} writtenOn={noteForNow.visit_date} />
          )}
          {visitStep === 1 && (
            <PhotoPicker
              label="Before photo"
              inputId="intake-photo"
              file={intakeFile}
              onPick={setIntakeFile}
              disabled={isBusy}
            />
          )}

          {visitStep === 2 && (
            <>
              <div className={`timer timer-${timerStatus}`}>
                <TimerDial status={timerStatus} elapsedMs={elapsedMs} startedAt={startedAt} />
                {timerStatus === 'idle' && (
                  <button type="button" className="primary timer-main" onClick={startTimer}>
                    Start timer
                  </button>
                )}
                {timerStatus === 'running' && (
                  <button type="button" className="timer-main timer-stop" onClick={stopTimer}>
                    Stop timer
                  </button>
                )}
                {timerStatus !== 'idle' && (
                  <button type="button" className="linkish timer-reset" onClick={requestResetTimer}>
                    Reset timer
                  </button>
                )}
              </div>
              <div className="field timer-minutes">
                <label htmlFor="actual_minutes">Minutes groomed</label>
                <div className="input-suffix">
                  <input
                    id="actual_minutes"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={actualMinutes}
                    onChange={(e) => setActualMinutes(e.target.value)}
                  />
                  <span aria-hidden>min</span>
                </div>
                <p className="step-meta">
                  Fills in when you stop the timer. Forgot to start it? Type the minutes.
                </p>
              </div>
            </>
          )}

          {visitStep === 3 && (
            <div className="visit-details">
              {/* Three short lists (the groom, the money, the coat) and the
                  photo, instead of one long form. On a computer they are two
                  columns that stack on their own; on a phone the columns
                  dissolve and `order` puts them back in entry order. */}
              <div className="visit-col">
                <div className="rows visit-groom">
                  {/* Today, as one line, until it's changed: nearly every groom is
                      logged the day it happens. */}
                  <DateLine
                    id="visit_date"
                    label="Date"
                    value={visitDate}
                    onChange={setVisitDate}
                    min="2000-01-01"
                    max={todayISODate()}
                    today={todayISODate()}
                    disabled={isBusy}
                  />
                  <div className="field">
                    <label htmlFor="service_id">Service</label>
                    <select
                      id="service_id"
                      value={serviceId}
                      onChange={(e) => setServiceId(e.target.value)}
                      disabled={isBusy || services.length === 0}
                    >
                      <option value="">Select package…</option>
                      {services.map((s) => (
                        <option key={s.service_id} value={String(s.service_id)}>
                          {s.name_en ?? s.slug ?? `Service ${s.service_id}`}
                          {s.base_minutes != null ? ` (~${s.base_minutes} min)` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  {addOns.length > 0 && (
                    <div className="field">
                      <label id="add_ons_label">Add-ons</label>
                      <div
                        className="chip-row"
                        role="group"
                        aria-labelledby="add_ons_label"
                      >
                        {addOns.map((a) => {
                          const on = addOnIds.includes(a.add_on_id)
                          return (
                            <label
                              key={a.add_on_id}
                              className={`chip ${on ? 'chip-on' : ''}`}
                            >
                              <input
                                type="checkbox"
                                checked={on}
                                disabled={isBusy}
                                onChange={() => toggleAddOn(a.add_on_id)}
                              />
                              {a.name_en ?? a.slug}
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
                <div className="rows visit-coat">
                  <ConditionPicker
                    id="condition_score"
                    value={conditionScore}
                    onChange={setConditionScore}
                    disabled={isBusy}
                  />
                  <label className="checkbox-row" htmlFor="shaved_down">
                    <input
                      id="shaved_down"
                      type="checkbox"
                      checked={shavedDown}
                      onChange={(e) => setShavedDown(e.target.checked)}
                      disabled={isBusy}
                    />
                    Shaved down
                  </label>
                  <div className="field">
                    <label htmlFor="surprise">What surprised me</label>
                    <input
                      id="surprise"
                      type="text"
                      placeholder="optional"
                      value={surprise}
                      onChange={(e) => setSurprise(e.target.value)}
                    />
                  </div>
                  <NextTimeField
                    id="next_time_note"
                    value={nextNote}
                    onChange={setNextNote}
                    last={noteForNow?.note ?? null}
                    disabled={isBusy}
                  />
                </div>
              </div>
              <div className="visit-col">
                <MoneyFields
                  idPrefix=""
                  value={money}
                  onChange={setMoney}
                  disabled={isBusy}
                  listFrom={listFrom}
                />
                <PhotoPicker
                  label="After photo"
                  inputId="after-photo"
                  file={afterFile}
                  onPick={setAfterFile}
                  disabled={isBusy}
                />
              </div>
            </div>
          )}
          </div>

          {/* One bar for all three steps: Back on the left (kept as an empty
              slot on step 1 so Continue never moves), the step's action right. */}
          <div className="actions action-bar wizard-bar">
            <button
              type="button"
              className={`step-back${visitStep === 1 ? ' slot-placeholder' : ''}`}
              onClick={() => goStep((visitStep - 1) as VisitStep)}
              disabled={isBusy || visitStep === 1}
              aria-hidden={visitStep === 1 ? true : undefined}
            >
              ← Back
            </button>
            {visitStep === 1 && (
              <button type="button" className="primary" onClick={() => goStep(2)}>
                Continue
              </button>
            )}
            {visitStep === 2 && (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  if (Number(actualMinutes) < 1) {
                    setMessage(
                      timerStatus === 'running'
                        ? 'Stop the timer first, or type the minutes.'
                        : 'Need the minutes: use the timer or type them.',
                    )
                    return
                  }
                  setMessage('')
                  goStep(3)
                }}
              >
                Continue
              </button>
            )}
            {visitStep === 3 && (
              <button
                type="button"
                className={isBusy ? 'primary btn-busy' : 'primary'}
                aria-busy={isBusy}
                onClick={saveVisit}
                disabled={isBusy}
              >
                Save visit
              </button>
            )}
          </div>
        </section>
      )}
    </>
  )
}
