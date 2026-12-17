import { useEffect, useState } from 'react'
import {
  countCash,
  errorMessage,
  fetchCashExpected,
  saveMoneySettings,
  saveOpeningCash,
  type CashCount,
  type CashExplain,
  type MoneySetup,
  type VatRate,
} from './api'
import { dayLabel, euroCents } from './booksModel'
import { AmountInput, DateLine, FormActions, Segmented } from './MoneyForm'
import type { MoneyDone } from './MoneySaved'

/**
 * The cash box (#269): count what's in it, see what the books expect, and
 * say what any difference was (money taken out or put in by the owner, or a
 * plain difference with a note); it's booked as such.
 *
 * Two steps the first time, one ever after: the box is set up once (was there
 * cash in it when the books started?), then it's only counted.
 */
export function CashCountForm({
  setup,
  onSaved,
  onCancel,
}: {
  setup: MoneySetup
  onSaved: (done: MoneyDone) => void
  onCancel: () => void
}) {
  const thisYear = Number(setup.today.slice(0, 4))
  // Never set up: one question first, then the count.
  const firstTime = !setup.opening_set
  const [step, setStep] = useState<'setup' | 'count'>(firstTime ? 'setup' : 'count')
  const [start, setStart] = useState<'empty' | 'cash'>('empty')
  const [opening, setOpening] = useState('')
  const [countedOn, setCountedOn] = useState(setup.today)
  const [counted, setCounted] = useState('')
  const [expected, setExpected] = useState<number | null>(null)
  const [explain, setExplain] = useState<CashExplain | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let cancelled = false
    fetchCashExpected(countedOn)
      .then((c: CashCount) => {
        if (!cancelled) setExpected(Number(c.expected))
      })
      .catch(() => {
        if (!cancelled) setExpected(null)
      })
    return () => {
      cancelled = true
    }
  }, [countedOn])

  // The starting cash isn't saved yet, so add it to what the books expect.
  const openingAmount = firstTime && start === 'cash' ? (cashAmount(opening) ?? 0) : 0
  const expecting = expected === null ? null : Math.round((expected + openingAmount) * 100) / 100
  // Unlike a price, zero is a real count (an empty box).
  const countedAmount = cashAmount(counted)
  const difference =
    countedAmount !== null && expecting !== null
      ? Math.round((countedAmount - expecting) * 100) / 100
      : null
  // The chosen explanation must fit the direction of the difference.
  const choice =
    difference === null || difference === 0
      ? null
      : explain === 'owner_draw' && difference > 0
        ? null
        : explain === 'owner_contribution' && difference < 0
          ? null
          : explain

  async function save(): Promise<void> {
    if (countedAmount === null) {
      setProblem('Enter what you counted.')
      return
    }
    if (difference !== null && difference !== 0 && choice === null) {
      setProblem('Say what the difference was.')
      return
    }
    if (choice === 'difference' && note.trim() === '') {
      setProblem('Add a note on what might explain it.')
      return
    }
    setBusy(true)
    setProblem('')
    try {
      if (firstTime && openingAmount > 0) await saveOpeningCash(openingAmount.toFixed(2))
      const saved = await countCash({
        counted_on: countedOn,
        counted: countedAmount.toFixed(2),
        explain: difference === 0 ? null : choice,
        note: note.trim() === '' ? null : note.trim(),
      })
      const diff = Number(saved.difference)
      onSaved({
        title: 'Cash counted',
        amount: euroCents(Number(saved.counted)),
        detail:
          diff === 0
            ? 'Matches the books'
            : `${euroCents(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than the books expected`,
        note:
          diff === 0
            ? undefined
            : choice === 'owner_draw'
              ? 'Booked as money you took out.'
              : choice === 'owner_contribution'
                ? 'Booked as money you put in.'
                : 'Booked as a cash difference, with your note.',
      })
    } catch (err) {
      setProblem(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const when = countedOn === setup.today ? 'today' : `on ${dayLabel(countedOn, thisYear)}`

  if (step === 'setup') {
    return (
      <section className="books-form" aria-labelledby="count-title">
        <header className="books-form-head">
          <h2 id="count-title" className="books-form-title">
            Set up the cash box
          </h2>
          <p className="books-form-sub">
            Once, before the first count. Was there cash in the box on{' '}
            {dayLabel(setup.starts_on, thisYear)}, when the books started?
          </p>
        </header>
        <Segmented
          name="cash_start"
          label="Cash in the box when the books started"
          hideLabel
          options={[
            { value: 'empty', label: 'It was empty' },
            { value: 'cash', label: 'There was cash' },
          ]}
          value={start}
          onChange={(next) => {
            setStart(next)
            setProblem('')
          }}
        />
        {start === 'cash' && (
          <AmountInput
            id="opening_amount"
            label="Starting cash"
            value={opening}
            onChange={(v) => {
              setOpening(v)
              setProblem('')
            }}
            autoFocus
          />
        )}
        {problem && (
          <p className="books-problem" role="alert">
            {problem}
          </p>
        )}
        <FormActions
          onCancel={onCancel}
          onSave={() => {
            if (start === 'cash' && !((cashAmount(opening) ?? 0) > 0)) {
              setProblem('Enter the starting cash, or pick "It was empty".')
              return
            }
            setProblem('')
            setStep('count')
          }}
          saveLabel="Next"
          busy={false}
        />
      </section>
    )
  }

  return (
    <section className="books-form" aria-labelledby="count-title">
      <header className="books-form-head">
        <h2 id="count-title" className="books-form-title">
          Count the cash
        </h2>
        <p className="books-form-sub">
          {setup.last_count
            ? `Last counted ${dayLabel(setup.last_count.counted_on, thisYear)}.`
            : 'The first count.'}
        </p>
      </header>

      <AmountInput
        id="count_amount"
        label="In the box now"
        value={counted}
        onChange={(v) => {
          setCounted(v)
          setProblem('')
        }}
        disabled={busy}
        autoFocus
      />

      {/* What the books expect, and how the count compares, in one place. */}
      <div
        className={`books-compare${
          difference === null ? '' : difference === 0 ? ' is-match' : ' is-off'
        }`}
        aria-live="polite"
      >
        <span className="books-compare-label">The books expect {when}</span>
        <span className="books-compare-value">
          {expecting === null ? '…' : euroCents(expecting)}
        </span>
        {difference !== null && (
          <span className="books-compare-result">
            {difference === 0
              ? 'It matches. Nothing else to do.'
              : `${euroCents(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} in the box`}
          </span>
        )}
      </div>

      {difference !== null && difference !== 0 && (
        <>
          <Segmented<CashExplain>
            name="cash_explain"
            label="What happened?"
            options={[
              difference < 0
                ? { value: 'owner_draw', label: 'I took money out' }
                : { value: 'owner_contribution', label: 'I put money in' },
              { value: 'difference', label: 'Something else' },
            ]}
            value={choice}
            onChange={(next) => {
              setExplain(next)
              setProblem('')
            }}
            disabled={busy}
          />
          {difference < 0 && choice !== 'difference' && (
            <p className="field-note">
              Paid for something from the box and not logged it yet? Cancel, add the expense, then
              count again.
            </p>
          )}
          {choice === 'difference' && (
            <div className="rows">
              <div className="field">
                <label htmlFor="count_note">What might explain it?</label>
                <textarea
                  id="count_note"
                  rows={2}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value)
                    setProblem('')
                  }}
                  disabled={busy}
                  placeholder="e.g. change given wrong, coins under the till"
                />
              </div>
            </div>
          )}
        </>
      )}

      <div className="rows">
        <DateLine
          id="count_date"
          label="Counted"
          value={countedOn}
          onChange={setCountedOn}
          min={setup.starts_on}
          max={setup.today}
          today={setup.today}
          disabled={busy}
        />
      </div>

      {problem && (
        <p className="books-problem" role="alert">
          {problem}
        </p>
      )}
      <FormActions onCancel={onCancel} onSave={() => void save()} saveLabel="Save count" busy={busy} />
    </section>
  )
}

/** "12,50" or "12.50" → 12.5; empty or not a number → null. Zero counts. */
function cashAmount(text: string): number | null {
  const trimmed = text.trim().replace(',', '.')
  if (trimmed === '') return null
  const n = Number(trimmed)
  return Number.isFinite(n) && n >= 0 ? n : null
}

const VAT_CHOICES: VatRate[] = [19, 7, 0]

/** What can be set in the app: the VAT inside groom prices. */
export function MoneySettingsForm({
  setup,
  onSaved,
  onCancel,
}: {
  setup: MoneySetup
  onSaved: (next: MoneySetup) => void
  onCancel: () => void
}) {
  const thisYear = Number(setup.today.slice(0, 4))
  const [rate, setRate] = useState<VatRate>(setup.income_vat_rate)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function save(): Promise<void> {
    setBusy(true)
    setProblem('')
    try {
      onSaved(await saveMoneySettings(rate))
    } catch (err) {
      setProblem(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const example = 100
  const vat = Math.round((example * rate * 100) / (100 + rate)) / 100

  return (
    <section className="books-form" aria-labelledby="settings-title">
      <header className="books-form-head">
        <h2 id="settings-title" className="books-form-title">
          Money settings
        </h2>
      </header>
      <div className="books-block">
        <Segmented<string>
          name="income_vat"
          label="VAT inside groom prices and tips"
          options={VAT_CHOICES.map((r) => ({ value: String(r), label: r === 0 ? 'None' : `${r}%` }))}
          value={String(rate)}
          onChange={(v) => setRate(Number(v) as VatRate)}
          disabled={busy}
        />
        <p className="field-note">
          Prices are what the customer pays, VAT included: a {euroCents(example)} groom is{' '}
          {euroCents(example - vat)} + {euroCents(vat)} VAT. A change applies to grooms booked from
          now on; income already in the books keeps its rate.
        </p>
      </div>
      <dl className="books-facts">
        <div>
          <dt>Books start</dt>
          <dd>{dayLabel(setup.starts_on, thisYear)}</dd>
        </div>
        <div>
          <dt>Card payments</dt>
          <dd>
            {setup.bank_enabled ? 'On' : 'Off'}
            <span className="books-muted">
              {setup.bank_enabled ? '' : ' · switched on with the business account and card reader'}
            </span>
          </dd>
        </div>
      </dl>
      {problem && (
        <p className="books-problem" role="alert">
          {problem}
        </p>
      )}
      <FormActions onCancel={onCancel} onSave={() => void save()} saveLabel="Save" busy={busy} />
    </section>
  )
}
