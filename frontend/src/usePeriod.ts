/**
 * Week · Month · All, the one period picker Home and Money share (0.12.0).
 *
 * A period is a mode plus the first day of the week (Monday) or month being
 * looked at. The mode is remembered per page; the week and month always start
 * on the current ones.
 */

import { useEffect, useState } from 'react'
import {
  addDays,
  addMonths,
  firstOfMonth,
  formatMonthRange,
  formatMonthTitle,
  formatShortDate,
  formatWeekRange,
  lastOfMonth,
  mondayOf,
  parseISODate,
  toISODate,
} from './dates'

export type PeriodMode = 'week' | 'month' | 'all'

export type Period = {
  mode: PeriodMode
  setMode: (mode: PeriodMode) => void
  /** First day (inclusive). All: '' (the caller knows where "all" starts). */
  start: string
  /** Last day (inclusive). All: ''. */
  end: string
  /** Changes whenever the period does: for keying requests and animations. */
  key: string
  /** "This week", "Last month", "Week of Nov 9", "October 2026", "All time" */
  title: string
  /** "Dec 14–20", "Dec 1–31"; '' for all */
  range: string
  canPrev: boolean
  canNext: boolean
  goPrev: () => void
  goNext: () => void
  /** Not on the current week or month: show "Back to this week". */
  away: boolean
  backLabel: string
  goCurrent: () => void
  /** Move to the week or month holding this day (e.g. a date just saved). */
  show: (iso: string) => void
}

function readMode(storageKey: string): PeriodMode | null {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw === 'month' || raw === 'week' || raw === 'all') return raw
  } catch {
    /* private mode / blocked storage */
  }
  return null
}

function writeMode(storageKey: string, mode: PeriodMode): void {
  try {
    localStorage.setItem(storageKey, mode)
  } catch {
    /* ignore */
  }
}

/**
 * @param storageKey where the chosen mode is remembered
 * @param opts.earliest no going back past the week/month holding this day
 *   (Money: the start of the books)
 * @param opts.defaultMode used when nothing is remembered yet
 */
export function usePeriod(
  storageKey: string,
  opts: { earliest?: string | null; defaultMode?: PeriodMode } = {},
): Period {
  const [mode, setModeState] = useState<PeriodMode>(
    () => readMode(storageKey) ?? opts.defaultMode ?? 'week',
  )
  const now = new Date()
  const thisMonday = toISODate(mondayOf(now))
  const thisMonth = toISODate(firstOfMonth(now))
  const [weekStart, setWeekStart] = useState(thisMonday)
  const [monthStart, setMonthStart] = useState(thisMonth)

  useEffect(() => {
    writeMode(storageKey, mode)
  }, [storageKey, mode])

  const weekEnd = toISODate(addDays(parseISODate(weekStart), 6))
  const monthEnd = toISODate(lastOfMonth(parseISODate(monthStart)))
  const earliestWeek = opts.earliest ? toISODate(mondayOf(parseISODate(opts.earliest))) : null
  const earliestMonth = opts.earliest ? toISODate(firstOfMonth(parseISODate(opts.earliest))) : null

  const weeksBack = Math.round(
    (parseISODate(thisMonday).getTime() - parseISODate(weekStart).getTime()) /
      (7 * 24 * 60 * 60 * 1000),
  )
  const monthsBack =
    (parseISODate(thisMonth).getFullYear() - parseISODate(monthStart).getFullYear()) * 12 +
    (parseISODate(thisMonth).getMonth() - parseISODate(monthStart).getMonth())

  const start = mode === 'week' ? weekStart : mode === 'month' ? monthStart : ''
  const end = mode === 'week' ? weekEnd : mode === 'month' ? monthEnd : ''

  const title =
    mode === 'all'
      ? 'All time'
      : mode === 'week'
        ? weeksBack === 0
          ? 'This week'
          : weeksBack === 1
            ? 'Last week'
            : `Week of ${formatShortDate(weekStart)}`
        : monthsBack === 0
          ? 'This month'
          : monthsBack === 1
            ? 'Last month'
            : formatMonthTitle(monthStart)

  const canPrev =
    mode === 'week'
      ? earliestWeek === null || weekStart > earliestWeek
      : mode === 'month'
        ? earliestMonth === null || monthStart > earliestMonth
        : false
  const canNext =
    mode === 'week' ? weekStart < thisMonday : mode === 'month' ? monthStart < thisMonth : false

  return {
    mode,
    setMode: setModeState,
    start,
    end,
    key: mode === 'all' ? 'all' : `${mode}:${start}`,
    title,
    range:
      mode === 'week'
        ? formatWeekRange(weekStart, weekEnd)
        : mode === 'month'
          ? formatMonthRange(monthStart, monthEnd)
          : '',
    canPrev,
    canNext,
    goPrev: () => {
      if (!canPrev) return
      if (mode === 'week') setWeekStart(toISODate(addDays(parseISODate(weekStart), -7)))
      else if (mode === 'month') setMonthStart(toISODate(addMonths(parseISODate(monthStart), -1)))
    },
    goNext: () => {
      if (!canNext) return
      if (mode === 'week') setWeekStart(toISODate(addDays(parseISODate(weekStart), 7)))
      else if (mode === 'month') setMonthStart(toISODate(addMonths(parseISODate(monthStart), 1)))
    },
    away: mode === 'week' ? weeksBack > 0 : mode === 'month' ? monthsBack > 0 : false,
    backLabel: mode === 'week' ? 'Back to this week' : 'Back to this month',
    goCurrent: () => {
      if (mode === 'week') setWeekStart(thisMonday)
      else if (mode === 'month') setMonthStart(thisMonth)
    },
    show: (iso: string) => {
      const day = parseISODate(iso)
      setWeekStart(toISODate(mondayOf(day)))
      setMonthStart(toISODate(firstOfMonth(day)))
    },
  }
}
