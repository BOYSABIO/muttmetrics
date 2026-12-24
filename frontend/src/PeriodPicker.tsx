/**
 * Week · Month · All with ‹ range › — the same control on Home and Money, and
 * without All on the calendar. State lives in usePeriod; this only draws it. Styles: App.css (.period-*).
 */

import type { CSSProperties } from 'react'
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

/** The switch in front of the range: a thumb slides behind the one that's on. */
export function ModeSwitch<M extends string>({
  modes,
  mode,
  label,
  onMode,
}: {
  modes: { mode: M; label: string; aria?: string }[]
  mode: M
  label: string
  onMode: (mode: M) => void
}) {
  return (
    <div
      className="period-mode"
      role="group"
      aria-label={label}
      data-mode={mode}
      style={{ '--modes': modes.length } as CSSProperties}
    >
      {modes.map((m) => (
        <button
          key={m.mode}
          type="button"
          className={mode === m.mode ? 'period-mode-btn period-mode-btn-active' : 'period-mode-btn'}
          aria-pressed={mode === m.mode}
          aria-label={m.aria}
          onClick={() => onMode(m.mode)}
        >
          {m.label}
        </button>
      ))}
    </div>
  )
}

/** ‹ range › */
export function RangeStepper({
  range,
  unit,
  canPrev = true,
  canNext = true,
  onPrev,
  onNext,
}: {
  range: string
  unit: 'week' | 'month'
  canPrev?: boolean
  canNext?: boolean
  onPrev: () => void
  onNext: () => void
}) {
  return (
    <div className="week-nav-pill">
      <button
        type="button"
        className="week-nav-btn"
        aria-label={`Previous ${unit}`}
        disabled={!canPrev}
        onClick={onPrev}
      >
        <Chevron dir="left" />
      </button>
      <p className="week-nav-range" aria-live="polite">
        {range}
      </p>
      <button
        type="button"
        className="week-nav-btn"
        aria-label={`Next ${unit}`}
        disabled={!canNext}
        onClick={onNext}
      >
        <Chevron dir="right" />
      </button>
    </div>
  )
}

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
      <ModeSwitch
        modes={MODES}
        mode={mode}
        label="Week, month, or all time"
        onMode={period.setMode}
      />
      {mode === 'all' ? (
        <div className="week-nav-pill week-nav-pill-static">
          <p className="week-nav-range" aria-live="polite">
            {allLabel}
          </p>
        </div>
      ) : (
        <RangeStepper
          range={period.range}
          unit={mode}
          canPrev={period.canPrev}
          canNext={period.canNext}
          onPrev={period.goPrev}
          onNext={period.goNext}
        />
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
      {/* The way back is under the controls, so showing it never moves them. */}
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
