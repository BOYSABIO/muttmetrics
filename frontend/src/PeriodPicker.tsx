/**
 * Week · Month · All with ‹ range › — the same control on Home and Money.
 * State lives in usePeriod; this only draws it. Styles: App.css (.period-*).
 */

import type { Period, PeriodMode } from './usePeriod'

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path
        d={dir === 'left' ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

const MODES: { mode: PeriodMode; label: string; aria?: string }[] = [
  { mode: 'week', label: 'Week' },
  { mode: 'month', label: 'Month' },
  { mode: 'all', label: 'All', aria: 'All time' },
]

export function PeriodPicker({
  period,
  allLabel,
}: {
  period: Period
  /** What "All" covers: "Since Mar 2". */
  allLabel: string
}) {
  const { mode } = period
  return (
    <div className="week-nav period-picker" role="group" aria-label="Period">
      <div
        className="period-mode"
        role="group"
        aria-label="Week, month, or all time"
        data-mode={mode}
      >
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            className={mode === m.mode ? 'period-mode-btn period-mode-btn-active' : 'period-mode-btn'}
            aria-pressed={mode === m.mode}
            aria-label={m.aria}
            onClick={() => period.setMode(m.mode)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {mode === 'all' ? (
        <div className="week-nav-pill week-nav-pill-static">
          <p className="week-nav-range" aria-live="polite">
            {allLabel}
          </p>
        </div>
      ) : (
        <div className="week-nav-pill">
          <button
            type="button"
            className="week-nav-btn"
            aria-label={mode === 'week' ? 'Previous week' : 'Previous month'}
            disabled={!period.canPrev}
            onClick={period.goPrev}
          >
            <Chevron dir="left" />
          </button>
          <p className="week-nav-range" aria-live="polite">
            {period.range}
          </p>
          <button
            type="button"
            className="week-nav-btn"
            aria-label={mode === 'week' ? 'Next week' : 'Next month'}
            disabled={!period.canNext}
            onClick={period.goNext}
          >
            <Chevron dir="right" />
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * The page's header: title and picker on one line, then a quiet line with
 * what the period is and, when you've stepped away, the way back.
 */
export function PeriodHeader({
  title,
  meta,
  period,
  allLabel,
}: {
  title: string
  /** A quiet line under the title; leave it out when the title says it. */
  meta?: string
  period: Period
  allLabel: string
}) {
  return (
    <header className="app-header this-week-header">
      <div className="this-week-title-row">
        <h1>{title}</h1>
        <PeriodPicker period={period} allLabel={allLabel} />
      </div>
      {/* The way back lives on this line so showing it never moves the controls. */}
      <div className="this-week-meta-row">
        {meta ? <p className="step-meta">{meta}</p> : null}
        {period.away && (
          <button type="button" className="week-nav-today" onClick={period.goCurrent}>
            {period.backLabel}
          </button>
        )}
      </div>
    </header>
  )
}
