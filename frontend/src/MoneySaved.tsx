/**
 * After saving money (0.12.0): a small card over the page, the way a groom
 * gets its saved screen, but quieter. The stamp, what was saved, and the one
 * thing to do about it (write the number on the receipt). Done closes it;
 * the list underneath already shows the new entry.
 */

import { useEffect, useRef } from 'react'
import { haptic } from './motion'

export type MoneyDone = {
  /** "Expense saved", "Money taken out", "Cash counted" */
  title: string
  /** "−€12.50", "€180.00" */
  amount: string
  /** "Syn Corner Shop · Office & other" */
  detail: string
  /** Our filing number, when there's paper to write it on. */
  number?: string | null
  /** Above the number: "Write this on the receipt:" */
  numberHint?: string
  /** A quiet last line: what to do next, or what was booked. */
  note?: string
  /** Expenses come in batches: start the next one straight away. */
  another?: boolean
}

export function MoneySavedPopup({
  done,
  onAnother,
  onClose,
}: {
  done: MoneyDone
  onAnother: () => void
  onClose: () => void
}) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    haptic([14, 60, 24])
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="money-done-backdrop" onClick={onClose}>
      <section
        className="money-done"
        role="dialog"
        aria-modal="true"
        aria-labelledby="money-done-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="money-done-stamp" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="30" height="30" fill="none">
            <path className="saved-check" d="M11 25.5l9 9L37 15.5" />
          </svg>
        </div>
        <p id="money-done-title" className="money-done-title" role="status">
          {done.title}
        </p>
        <p className="money-done-amount">{done.amount}</p>
        <p className="money-done-detail">{done.detail}</p>
        {done.number ? (
          <div className="money-done-number-wrap">
            {done.numberHint ? <p className="money-done-hint">{done.numberHint}</p> : null}
            <p className="money-done-number">{done.number}</p>
          </div>
        ) : null}
        {done.note ? <p className="money-done-note">{done.note}</p> : null}
        <div className="money-done-actions">
          {done.another ? (
            <button type="button" className="ghost" onClick={onAnother}>
              Add another
            </button>
          ) : null}
          <button ref={closeRef} type="button" className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </section>
    </div>
  )
}
