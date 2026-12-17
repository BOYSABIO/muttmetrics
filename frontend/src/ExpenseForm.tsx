import { useEffect, useMemo, useState } from 'react'
import {
  errorMessage,
  fileUrl,
  reverseEntry,
  saveExpense,
  type Counterparty,
  type ExpenseBody,
  type MoneyAccount,
  type MoneySaved,
  type MoneySetup,
  type NoReceiptReason,
  type DocumentRef,
  type VatRate,
} from './api'
import {
  PAID_WITH_LABEL,
  SELF_MADE_REASONS,
  VAT_RATES,
  amountOf,
  dayLabel,
  euroCents,
  vatPreview,
} from './booksModel'

type Line = { amount: string; rate: VatRate; printedVat: string | null }

/** What a "Log again" or a correction starts from. */
export type ExpensePrefill = {
  happenedOn?: string
  categoryId: number | null
  counterparty: string
  counterpartyAddress?: string | null
  paidWith: MoneyAccount
  note: string
  lines: { amount: string; rate: VatRate }[]
  /** A correction keeps the paper on file, with its number (and photo, if any). */
  document?: DocumentRef | null
  noReceipt?: NoReceiptReason | null
}

/** The entry being corrected: it's cancelled (with the reason) when this saves. */
export type Correcting = { entryId: number; summary: string }

type ExpenseFormProps = {
  setup: MoneySetup
  counterparties: Counterparty[]
  prefill: ExpensePrefill | null
  correcting: Correcting | null
  onSaved: (saved: MoneySaved) => void
  onCancel: () => void
}

const MAX_LINES = 3
const ACCEPT = 'image/*,application/pdf,.pdf,.xml,text/xml,application/xml'

/** The reasons offered, in his words. ("self_made" stays valid for old entries.) */
const REASONS: { value: NoReceiptReason; label: string }[] = [
  { value: 'not_given', label: 'The shop gave none' },
  { value: 'lost', label: 'Lost it' },
  { value: 'later', label: "I'll add it later" },
]

function asRate(n: number): VatRate {
  return n === 7 ? 7 : n === 0 ? 0 : 19
}

function rateLabel(rate: VatRate): string {
  return rate === 0 ? 'no VAT' : `${rate}%`
}

/**
 * Add an expense (#268). One calm screen: what was paid, for what, to whom,
 * how, when, and the receipt. Everything the accountant needs is asked for;
 * only the optional parts (VAT details, a second VAT rate) fold away.
 *
 * Without a receipt (the shop gave none, or it's lost) the entry becomes a
 * self-made receipt: it then also needs the full name and address of who was
 * paid and what it was for, and it's saved without VAT, which can't be claimed
 * back without a proper receipt.
 */
export function ExpenseForm({
  setup,
  counterparties,
  prefill,
  correcting,
  onSaved,
  onCancel,
}: ExpenseFormProps) {
  const [file, setFile] = useState<File | null>(null)
  const [onFile, setOnFile] = useState<DocumentRef | null>(prefill?.document ?? null)
  const [noReceipt, setNoReceipt] = useState<NoReceiptReason | null>(prefill?.noReceipt ?? null)
  const [askingWhy, setAskingWhy] = useState(prefill?.noReceipt != null)
  const [lines, setLines] = useState<Line[]>(
    prefill?.lines.length
      ? prefill.lines.map((l) => ({ amount: l.amount, rate: l.rate, printedVat: null }))
      : [{ amount: '', rate: 19, printedVat: null }],
  )
  const [vatOpen, setVatOpen] = useState(false)
  const [vatTouched, setVatTouched] = useState(prefill !== null)
  const [happenedOn, setHappenedOn] = useState(prefill?.happenedOn ?? setup.today)
  const [dateOpen, setDateOpen] = useState(prefill?.happenedOn != null && prefill.happenedOn !== setup.today)
  const [categoryId, setCategoryId] = useState<number | null>(prefill?.categoryId ?? null)
  const [counterparty, setCounterparty] = useState(prefill?.counterparty ?? '')
  const [address, setAddress] = useState(prefill?.counterpartyAddress ?? '')
  const [paidWith, setPaidWith] = useState<MoneyAccount>(prefill?.paidWith ?? 'cash')
  const [note, setNote] = useState(prefill?.note ?? '')
  const [reason, setReason] = useState('')
  const [reversed, setReversed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  // A photo shows as a small preview; its URL is freed when the file changes.
  const preview = useMemo(
    () => (file !== null && file.type.startsWith('image/') ? URL.createObjectURL(file) : null),
    [file],
  )
  useEffect(() => {
    return () => {
      if (preview !== null) URL.revokeObjectURL(preview)
    }
  }, [preview])

  const category = setup.categories.find((c) => c.category_id === categoryId) ?? null
  const onFilePhoto = onFile?.files[0] ?? null
  const hasReceipt = file !== null || onFilePhoto !== null
  // No receipt at all (not "later"): a self-made receipt, no VAT.
  const selfMade = !hasReceipt && noReceipt !== null && SELF_MADE_REASONS.includes(noReceipt)
  const effectiveLines: Line[] = selfMade
    ? lines.map((l) => ({ ...l, rate: 0, printedVat: null }))
    : lines
  const total = effectiveLines.reduce((sum, l) => sum + (amountOf(l.amount) ?? 0), 0)
  const vatTotal = effectiveLines.reduce((sum, l) => {
    const amount = amountOf(l.amount)
    if (amount === null) return sum
    return sum + (amountOf(l.printedVat ?? '') ?? vatPreview(amount, l.rate))
  }, 0)
  const split = lines.length > 1
  const accounts: MoneyAccount[] = setup.bank_enabled ? ['cash', 'bank', 'owner'] : ['cash', 'owner']
  const thisYear = Number(setup.today.slice(0, 4))

  const known = useMemo(
    () => new Map(counterparties.map((c) => [c.name.toLowerCase(), c])),
    [counterparties],
  )

  function pickCategory(id: number | null): void {
    setCategoryId(id)
    const picked = setup.categories.find((c) => c.category_id === id)
    // Until he sets a rate himself, the category's usual rate applies.
    if (picked && !vatTouched && lines.length === 1) {
      setLines([{ ...lines[0], rate: asRate(picked.default_vat_rate), printedVat: null }])
    }
  }

  function typeCounterparty(value: string): void {
    setCounterparty(value)
    const match = known.get(value.trim().toLowerCase())
    // A shop used before brings its usual category and rate along.
    if (match && match.category_id !== null && categoryId === null) {
      setCategoryId(match.category_id)
      if (match.vat_rate !== null && !vatTouched && lines.length === 1) {
        setLines([{ ...lines[0], rate: asRate(Number(match.vat_rate)), printedVat: null }])
      }
    }
  }

  function setLine(index: number, change: Partial<Line>): void {
    setLines(lines.map((l, i) => (i === index ? { ...l, ...change } : l)))
  }

  function chooseFile(picked: File | null): void {
    setFile(picked)
    if (picked !== null) {
      setOnFile(null)
      setNoReceipt(null)
      setAskingWhy(false)
    }
  }

  function check(): string {
    if (correcting !== null && !reversed && reason.trim().length < 3) {
      return 'Say what was wrong with the old entry.'
    }
    if (effectiveLines.some((l) => amountOf(l.amount) === null)) return 'Enter the amount paid.'
    if (categoryId === null) return 'Pick a category.'
    if (counterparty.trim() === '') return 'Which shop or company was paid?'
    if (!hasReceipt && onFile === null && noReceipt === null) {
      return 'Add the receipt, or tap "No receipt?" and say why.'
    }
    if (selfMade && address.trim() === '') {
      return 'Without a receipt, add the full name and address of who was paid.'
    }
    if (selfMade && note.trim() === '') return 'Without a receipt, say what it was for.'
    return ''
  }

  async function save(): Promise<void> {
    if (busy) return
    const missing = check()
    if (missing !== '') {
      setProblem(missing)
      return
    }
    setBusy(true)
    setProblem('')
    try {
      // A correction cancels the old entry first; a retry after a failed save
      // doesn't cancel it twice.
      if (correcting !== null && !reversed) {
        await reverseEntry(correcting.entryId, reason.trim())
        setReversed(true)
      }
      const body: ExpenseBody = {
        happened_on: happenedOn,
        paid_with: paidWith,
        category_id: categoryId!,
        counterparty: counterparty.trim(),
        counterparty_address: selfMade ? address.trim() : null,
        note: note.trim() === '' ? null : note.trim(),
        lines: effectiveLines.map((l) => {
          const printed = l.printedVat === null ? null : (amountOf(l.printedVat) ?? 0)
          return {
            gross: (amountOf(l.amount) ?? 0).toFixed(2),
            vat_rate: l.rate,
            ...(printed !== null ? { vat_amount: printed.toFixed(2) } : {}),
          }
        }),
        no_receipt_reason: hasReceipt ? null : noReceipt,
        existing_document_id: file === null && onFile !== null ? onFile.document_id : null,
      }
      onSaved(await saveExpense(body, file))
    } catch (err) {
      setProblem(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="books-form" aria-labelledby="expense-title">
      <header className="books-form-head">
        <h2 id="expense-title" className="books-form-title">
          {correcting ? 'Correct an expense' : 'Add an expense'}
        </h2>
      </header>

      {correcting && (
        <div className="books-correcting">
          <p className="books-correcting-what">
            Replacing <strong>{correcting.summary}</strong>. The old entry stays in the list,
            marked as corrected.
          </p>
          <div className="field">
            <label htmlFor="correct_reason">What was wrong?</label>
            <input
              id="correct_reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={busy || reversed}
              placeholder="e.g. wrong amount, wrong shop"
            />
          </div>
        </div>
      )}

      {/* Receipt ------------------------------------------------------ */}
      <div className="books-block">
        {onFile !== null ? (
          <div className="books-receipt-on-file">
            {onFilePhoto?.content_type === 'image/jpeg' ? (
              <img src={fileUrl(onFilePhoto.file_id, true)} alt="" className="books-receipt-thumb" />
            ) : (
              <span className="books-receipt-doc" aria-hidden>
                {onFilePhoto === null
                  ? 'B'
                  : onFilePhoto.content_type === 'application/pdf'
                    ? 'PDF'
                    : 'XML'}
              </span>
            )}
            <p>
              Number <strong>{onFile.number}</strong> stays with this expense
              {onFilePhoto === null ? <span className="books-muted"> (no photo yet)</span> : null}.
            </p>
          </div>
        ) : file !== null ? (
          <div className="books-receipt-on-file">
            {preview ? (
              <img src={preview} alt="" className="books-receipt-thumb" />
            ) : (
              <span className="books-receipt-doc" aria-hidden>
                {file.name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'FILE'}
              </span>
            )}
            <p>
              Receipt added. <span className="books-muted">Its number comes when you save.</span>
            </p>
            <button type="button" className="linkish" onClick={() => chooseFile(null)} disabled={busy}>
              Remove
            </button>
          </div>
        ) : (
          <div className="books-receipt-row">
            <label className="books-receipt-add">
              <input
                type="file"
                accept={ACCEPT}
                className="visually-hidden"
                onChange={(e) => chooseFile(e.target.files?.[0] ?? null)}
                disabled={busy}
              />
              <span className="books-receipt-add-icon" aria-hidden>
                ＋
              </span>
              <span>Add receipt</span>
            </label>
            {!askingWhy && (
              <button
                type="button"
                className="linkish"
                onClick={() => setAskingWhy(true)}
                disabled={busy}
              >
                No receipt?
              </button>
            )}
          </div>
        )}

        {!hasReceipt && askingWhy && (
          <fieldset className="books-no-receipt">
            <legend>Why is there no receipt?</legend>
            <div className="chip-row">
              {REASONS.map((r) => (
                <label key={r.value} className={`chip ${noReceipt === r.value ? 'chip-on' : ''}`}>
                  <input
                    type="radio"
                    name="no_receipt"
                    checked={noReceipt === r.value}
                    onChange={() => setNoReceipt(r.value)}
                    disabled={busy}
                  />
                  {r.label}
                </label>
              ))}
            </div>
            {selfMade && (
              <p className="books-explain">
                It&rsquo;s saved as a <strong>self-made receipt</strong> for the accountant: below,
                add who was paid (full name and address) and what it was for. Without a real receipt
                the VAT can&rsquo;t be claimed back, so it&rsquo;s saved without VAT.
              </p>
            )}
            {noReceipt === 'later' && (
              <p className="field-note">
                It gets its number now. Write the number on the receipt when you have it, then
                add a photo from the entry.
              </p>
            )}
          </fieldset>
        )}
      </div>

      {/* Amount + VAT ---------------------------------------------------------------- */}
      <div className="books-block">
        {!split ? (
          <div className="field books-amount">
            <label htmlFor="amount_0">Total paid</label>
            <div className="books-amount-input">
              <span aria-hidden>€</span>
              <input
                id="amount_0"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                placeholder="0.00"
                value={lines[0].amount}
                onChange={(e) => setLine(0, { amount: e.target.value })}
                disabled={busy}
              />
            </div>
          </div>
        ) : (
          <div className="books-lines">
            <p className="field-label">One part per VAT rate</p>
            {lines.map((line, i) => (
              <div key={i} className="books-line">
                <label className="visually-hidden" htmlFor={`amount_${i}`}>
                  Part at {line.rate}% (€)
                </label>
                <input
                  id={`amount_${i}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  placeholder="0.00"
                  value={line.amount}
                  onChange={(e) => setLine(i, { amount: e.target.value })}
                  disabled={busy}
                />
                <select
                  aria-label={`VAT for part ${i + 1}`}
                  value={line.rate}
                  onChange={(e) => setLine(i, { rate: asRate(Number(e.target.value)) })}
                  disabled={busy}
                >
                  {VAT_RATES.map((r) => (
                    <option key={r} value={r}>
                      {rateLabel(r)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="linkish"
                  aria-label={`Remove part ${i + 1}`}
                  onClick={() => setLines(lines.filter((_, j) => j !== i))}
                  disabled={busy}
                >
                  ✕
                </button>
              </div>
            ))}
            {lines.length < MAX_LINES && (
              <button
                type="button"
                className="linkish"
                onClick={() =>
                  setLines([...lines, { amount: '', rate: lines[0].rate === 19 ? 7 : 19, printedVat: null }])
                }
                disabled={busy}
              >
                + Another part
              </button>
            )}
          </div>
        )}

        {selfMade ? (
          <p className="books-vat-line">No VAT: there&rsquo;s no receipt to claim it with.</p>
        ) : (
          <p className="books-vat-line books-vat-preview">
            {total > 0 ? (
              <>
                Total {euroCents(total)} incl. {euroCents(vatTotal)} VAT
                {!split && ` (${rateLabel(lines[0].rate)})`}
              </>
            ) : (
              <>VAT {split ? 'by part' : rateLabel(lines[0].rate)}</>
            )}
            {' · '}
            <button type="button" className="linkish" onClick={() => setVatOpen(!vatOpen)} disabled={busy}>
              {vatOpen ? 'Done' : 'Change'}
            </button>
          </p>
        )}

        {vatOpen && !selfMade && (
          <div className="books-vat-panel">
            {!split && (
              <div className="chip-row" role="radiogroup" aria-label="VAT on the receipt">
                {VAT_RATES.map((rate) => (
                  <label key={rate} className={`chip ${lines[0].rate === rate ? 'chip-on' : ''}`}>
                    <input
                      type="radio"
                      name="vat_0"
                      checked={lines[0].rate === rate}
                      onChange={() => {
                        setVatTouched(true)
                        setLine(0, { rate, printedVat: null })
                      }}
                      disabled={busy}
                    />
                    {rate === 0 ? 'No VAT' : `${rate}%`}
                  </label>
                ))}
              </div>
            )}
            {!split && lines[0].rate !== 0 && (
              <div className="field books-printed-vat">
                <label htmlFor="printed_vat_0">VAT as printed on the receipt (€, if different)</label>
                <input
                  id="printed_vat_0"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  placeholder={
                    amountOf(lines[0].amount) !== null
                      ? vatPreview(amountOf(lines[0].amount)!, lines[0].rate).toFixed(2)
                      : ''
                  }
                  value={lines[0].printedVat ?? ''}
                  onChange={(e) => setLine(0, { printedVat: e.target.value === '' ? null : e.target.value })}
                  disabled={busy}
                />
              </div>
            )}
            {!split && (
              <button
                type="button"
                className="linkish"
                onClick={() => {
                  setVatTouched(true)
                  setLines([
                    { ...lines[0], printedVat: null },
                    { amount: '', rate: lines[0].rate === 19 ? 7 : 19, printedVat: null },
                  ])
                }}
                disabled={busy}
              >
                The receipt has two VAT rates
              </button>
            )}
          </div>
        )}
      </div>

      {/* What, who, how, when --------------------------------------------------------- */}
      <div className="books-block">
        <div className="field">
          <label htmlFor="expense_note">
            What was it for?{!selfMade && <span className="books-muted"> (optional)</span>}
          </label>
          <input
            id="expense_note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. shampoo, clipper blades, December rent"
            disabled={busy}
          />
        </div>

        <div className="field">
          <label htmlFor="expense_category">Category</label>
          <select
            id="expense_category"
            value={categoryId ?? ''}
            onChange={(e) => pickCategory(e.target.value === '' ? null : Number(e.target.value))}
            disabled={busy}
          >
            <option value="">Pick a category…</option>
            {setup.categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.name_en}
              </option>
            ))}
          </select>
          {category?.slug === 'tools' && (
            <p className="field-note">
              Something big (over about €800 before VAT)? Mention it in &ldquo;What was it
              for&rdquo;: the accountant may spread it over several years.
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="expense_counterparty">Shop or company</label>
          <input
            id="expense_counterparty"
            type="text"
            list="known_counterparties"
            autoComplete="off"
            value={counterparty}
            onChange={(e) => typeCounterparty(e.target.value)}
            placeholder="e.g. dm, Shell, Fressnapf, the landlord"
            disabled={busy}
          />
          <datalist id="known_counterparties">
            {counterparties.map((c) => (
              <option key={c.name} value={c.name} />
            ))}
          </datalist>
          {!selfMade && (
            <p className="field-note">The name as on the receipt. It doesn&rsquo;t need to be exact.</p>
          )}
        </div>

        {selfMade && (
          <div className="field">
            <label htmlFor="expense_address">Their full name and address</label>
            <textarea
              id="expense_address"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Shell Station Müller, Hauptstraße 5, 12345 Town"
              disabled={busy}
            />
          </div>
        )}

        <div className="field">
          <span className="field-label" id="paid_with_label">
            Paid with
          </span>
          <div className="books-segmented" role="radiogroup" aria-labelledby="paid_with_label">
            {accounts.map((a) => (
              <label key={a} className={paidWith === a ? 'is-on' : ''}>
                <input
                  type="radio"
                  name="paid_with"
                  checked={paidWith === a}
                  onChange={() => setPaidWith(a)}
                  disabled={busy}
                />
                {a === 'owner' ? 'My own money' : PAID_WITH_LABEL[a]}
              </label>
            ))}
          </div>
          {paidWith === 'owner' && (
            <p className="field-note">
              From your own pocket or personal account. It still counts as a business cost, and the
              same amount is recorded as money you put into the business. The cash box doesn&rsquo;t
              change.
            </p>
          )}
        </div>

        <div className="field">
          {dateOpen ? (
            <>
              <label htmlFor="expense_date">Date on the receipt</label>
              <input
                id="expense_date"
                type="date"
                value={happenedOn}
                min={setup.starts_on}
                max={setup.today}
                onChange={(e) => setHappenedOn(e.target.value)}
                disabled={busy}
              />
            </>
          ) : (
            <p className="books-date-line">
              <span className="field-label">Date</span>{' '}
              {dayLabel(happenedOn, thisYear)}
              {happenedOn === setup.today && <span className="books-muted"> (today)</span>}
              {' · '}
              <button type="button" className="linkish" onClick={() => setDateOpen(true)} disabled={busy}>
                Change
              </button>
            </p>
          )}
        </div>
      </div>

      {problem !== '' && (
        <p className="books-problem" role="alert">
          {problem}
        </p>
      )}

      <div className="books-form-actions">
        <button type="button" className="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className={`primary${busy ? ' btn-busy' : ''}`}
          onClick={() => void save()}
          disabled={busy}
        >
          {correcting ? 'Save correction' : 'Save expense'}
          {total > 0 && !busy ? ` · ${euroCents(total)}` : ''}
        </button>
      </div>
    </section>
  )
}
