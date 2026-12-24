import type { ReactNode } from 'react'
import { formatShortDate } from './dates'
import { IconNote } from './ui'

/**
 * "For next time": what the groomer wrote to himself after this pet's last
 * groom. The server decides what's current (the last groom's note), so there
 * is nothing to tick off: it goes when the next groom is saved.
 */
export function NextTimeCard({
  note,
  writtenOn,
  children,
}: {
  note: string
  writtenOn: string
  /** What you can do with it here, e.g. Edit. */
  children?: ReactNode
}) {
  return (
    <aside className="next-time" aria-label="For next time">
      <IconNote size={20} />
      <div className="next-time-body">
        <p className="next-time-label">For next time · {formatShortDate(writtenOn)}</p>
        <p className="next-time-text">{note}</p>
      </div>
      {children}
    </aside>
  )
}

/** The small mark on a pet in a list. */
export function NextTimeMark({ note }: { note: string | null }) {
  if (note === null) return null
  return (
    <span className="next-time-mark" role="img" aria-label="Note for next time" title={note}>
      <IconNote size={14} />
    </span>
  )
}

/** The box after a groom. `last` is the note this groom retires, if there was one. */
export function NextTimeField({
  id,
  value,
  onChange,
  last = null,
  disabled,
}: {
  id: string
  value: string
  onChange: (next: string) => void
  last?: string | null
  disabled: boolean
}) {
  return (
    <div className="field">
      <label htmlFor={id}>For next time</label>
      <textarea
        id={id}
        rows={2}
        maxLength={2000}
        placeholder="e.g. sore spot behind the left ear"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      />
      {last !== null && value.trim() === '' && (
        <p className="field-note">
          The last note goes away when you save.{' '}
          <button
            type="button"
            className="linkish"
            disabled={disabled}
            onClick={() => onChange(last)}
          >
            Keep it
          </button>
        </p>
      )}
    </div>
  )
}
