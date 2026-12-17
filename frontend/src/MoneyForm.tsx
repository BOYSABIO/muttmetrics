/**
 * The pieces every Money form is built from (0.12.0), so owner money, the
 * cash count and an expense look and behave the same: a big amount, a
 * segmented choice, a date that says "today" until changed, and Cancel /
 * Save at the bottom. Styles: books.css.
 */

import { useState, type ReactNode } from 'react'
import { dayLabel } from './booksModel'

export function AmountInput({
  id,
  label,
  value,
  onChange,
  disabled,
  autoFocus,
  hint,
  size = 'big',
}: {
  id: string
  label: string
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  autoFocus?: boolean
  /** A quiet line under the box. */
  hint?: ReactNode
  /** 'small' for a second amount that isn't the point of the form. */
  size?: 'big' | 'small'
}) {
  return (
    <div className={`field books-amount${size === 'small' ? ' books-amount-small' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="books-amount-input">
        <span aria-hidden>€</span>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          placeholder="0.00"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          autoFocus={autoFocus}
        />
      </div>
      {hint ? <p className="books-vat-line">{hint}</p> : null}
    </div>
  )
}

/** One of a few, as one pill split in parts (the same as "Paid with"). */
export function Segmented<T extends string>({
  name,
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  name: string
  label: string
  options: { value: T; label: string }[]
  value: T | null
  onChange: (next: T) => void
  disabled?: boolean
}) {
  return (
    <div className="field">
      <span className="field-label" id={`${name}_label`}>
        {label}
      </span>
      <div className="books-segmented" role="radiogroup" aria-labelledby={`${name}_label`}>
        {options.map((o) => (
          <label key={o.value} className={value === o.value ? 'is-on' : ''}>
            <input
              type="radio"
              name={name}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              disabled={disabled}
            />
            {o.label}
          </label>
        ))}
      </div>
    </div>
  )
}

/** "Date  Thu, Dec 17 (today) · Change": a date picker only when asked for. */
export function DateLine({
  id,
  label,
  value,
  onChange,
  min,
  max,
  today,
  disabled,
}: {
  id: string
  label: string
  value: string
  onChange: (next: string) => void
  min: string
  max: string
  today: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const thisYear = Number(today.slice(0, 4))
  return (
    <div className="field">
      {open ? (
        <>
          <label htmlFor={id}>{label}</label>
          <input
            id={id}
            type="date"
            value={value}
            min={min}
            max={max}
            onChange={(e) => e.target.value && onChange(e.target.value)}
            disabled={disabled}
          />
        </>
      ) : (
        <p className="books-date-line">
          <span className="field-label">{label}</span> {dayLabel(value, thisYear)}
          {value === today && <span className="books-muted"> (today)</span>}
          {' · '}
          <button type="button" className="linkish" onClick={() => setOpen(true)} disabled={disabled}>
            Change
          </button>
        </p>
      )}
    </div>
  )
}

/** Cancel and the one thing the form is for, always in reach at the bottom. */
export function FormActions({
  onCancel,
  onSave,
  saveLabel,
  busy,
}: {
  onCancel: () => void
  onSave: () => void
  saveLabel: string
  busy: boolean
}) {
  return (
    <div className="books-form-actions">
      <button type="button" className="ghost" onClick={onCancel} disabled={busy}>
        Cancel
      </button>
      <button
        type="button"
        className={`primary${busy ? ' btn-busy' : ''}`}
        onClick={onSave}
        disabled={busy}
      >
        {saveLabel}
      </button>
    </div>
  )
}
