/**
 * Display logic for the This week screen (0.6.5).
 *
 * Every rate still comes from the API (SQL, ADR-003, MIN_N). This module only
 * formats numbers, compares two periods the API already returned, and picks
 * what to say about them. No metric is computed here.
 *
 * One conversion happens here: Home shows money without VAT (#269), because
 * the VAT inside prices isn't the groomer's to spend. The API sends prices as
 * charged plus the rate (Money settings); `withoutVat` takes it out, the same
 * rule Money uses. Rent figures come from the API already without VAT.
 */

import type {
  AllTimeOut,
  EstimateBands,
  EurPerHourCell,
  MetricValue,
  PeriodSummary,
  RentMonth,
  UtilizationDay,
  UtilizationWeek,
} from './api'
import { conditionWord } from './condition'
import {
  addDays,
  formatShortDate,
  formatWeekday,
  mondayOf,
  parseISODate,
  toISODate,
} from './dates'

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

/** €119 at 19% → €100: the VAT inside a price taken out. */
export function withoutVat(amount: number, rate: number): number {
  return (amount * 100) / (100 + rate)
}

function rateWithoutVat(mv: MetricValue, rate: number): MetricValue {
  return mv.value === null ? mv : { ...mv, value: withoutVat(mv.value, rate) }
}

/** A period's amounts without VAT; counts and minutes stay as they are. */
export function summaryWithoutVat(s: PeriodSummary, rate: number): PeriodSummary {
  return {
    ...s,
    revenue_ex_tip: withoutVat(s.revenue_ex_tip, rate),
    revenue_inc_tip: withoutVat(s.revenue_inc_tip, rate),
    eur_per_hour_ex_tip: rateWithoutVat(s.eur_per_hour_ex_tip, rate),
    eur_per_hour_inc_tip: rateWithoutVat(s.eur_per_hour_inc_tip, rate),
  }
}

/** One coat row's €/hour without VAT. */
export function cellWithoutVat(c: EurPerHourCell, rate: number): EurPerHourCell {
  return {
    ...c,
    revenue_ex_tip: c.revenue_ex_tip === null ? null : withoutVat(c.revenue_ex_tip, rate),
    revenue_inc_tip: c.revenue_inc_tip === null ? null : withoutVat(c.revenue_inc_tip, rate),
    eur_per_hour_ex_tip: rateWithoutVat(c.eur_per_hour_ex_tip, rate),
    eur_per_hour_inc_tip: rateWithoutVat(c.eur_per_hour_inc_tip, rate),
  }
}

/** The rent month without VAT, when the API sent those figures. */
export function rentWithoutVat(rent: RentMonth): RentMonth {
  if (rent.take_home_net == null) return rent
  return { ...rent, take_home: rent.take_home_net, covered_on: rent.covered_on_net ?? null }
}

/** "€1,240", "−€80": a real minus sign for money that went out. */
export function formatSignedMoney(n: number): string {
  const rounded = Math.round(n)
  return rounded < 0 ? `−${formatMoney(-rounded)}` : formatMoney(rounded)
}

export function formatMoney(n: number): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(n)
}

/** "11h", "2.5h", "45 min". */
export function formatHours(minutes: number): string {
  if (minutes > 0 && minutes < 60) return `${minutes} min`
  const h = minutes / 60
  return `${Number(h.toFixed(h >= 10 ? 0 : 1))}h`
}

/** "4h" for the day cap. */
export function formatCap(minutes: number): string {
  return `${Number((minutes / 60).toFixed(1))}h`
}

// ---------------------------------------------------------------------------
// This period vs the previous one
// ---------------------------------------------------------------------------

export type Delta = {
  /** "€48", "2", "1.5h" (the arrow carries the direction), or "same" */
  text: string
  dir: 'up' | 'down' | 'same'
}

function dirOf(n: number): Delta['dir'] {
  return n > 0 ? 'up' : n < 0 ? 'down' : 'same'
}

/** A money change, rounded to euros: "€60" up, or "same". */
export function moneyDelta(now: number, before: number): Delta {
  const diff = Math.round(now - before)
  return diff === 0 ? { text: 'same', dir: 'same' } : { text: formatMoney(Math.abs(diff)), dir: dirOf(diff) }
}

export type SummaryDeltas = {
  takeHome: Delta
  grooms: Delta
  hours: Delta
  eurPerHour: Delta | null
}

/** null when the previous period had no grooms: "+€343 vs nothing" says nothing. */
export function summaryDeltas(
  cur: PeriodSummary,
  prev: PeriodSummary | null | undefined,
): SummaryDeltas | null {
  if (!prev || prev.visit_count === 0) return null
  const money = Math.round(cur.revenue_inc_tip - prev.revenue_inc_tip)
  const grooms = cur.visit_count - prev.visit_count
  const hours = (cur.groomed_minutes - prev.groomed_minutes) / 60
  const hoursRounded = Number(Math.abs(hours).toFixed(1))
  const a = cur.eur_per_hour_inc_tip.value
  const b = prev.eur_per_hour_inc_tip.value
  const rate = a !== null && b !== null ? Math.round(a - b) : null
  const delta = (n: number, text: string): Delta =>
    n === 0 ? { text: 'same', dir: 'same' } : { text, dir: dirOf(n) }
  return {
    takeHome: delta(money, formatMoney(Math.abs(money))),
    grooms: delta(grooms, String(Math.abs(grooms))),
    hours: delta(hoursRounded === 0 ? 0 : hours, `${hoursRounded}h`),
    eurPerHour: rate === null ? null : delta(rate, formatMoney(Math.abs(rate))),
  }
}

/** "vs last week", or "vs last week at this point" while the week is running. */
export function comparisonLabel(mode: 'week' | 'month', partial: boolean): string {
  return `vs last ${mode}${partial ? ' at this point' : ''}`
}

// ---------------------------------------------------------------------------
// Coat rows
// ---------------------------------------------------------------------------

/** Row label: the condition's word, or "Shave-down" for the shaved row. */
export function coatLabel(score: number | null, shaved: boolean): string {
  return shaved ? 'Shave-down' : conditionWord(score)
}

/** For sentences: "matted coats", "shave-downs". */
function coatPhrase(score: number | null, shaved: boolean): string {
  if (shaved) return 'shave-downs'
  const word = conditionWord(score)
  // "OK" stays in capitals mid-sentence.
  return `${word === word.toUpperCase() ? word : word.toLowerCase()} coats`
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Matted … Great, then the shave-down row last. */
export function sortCoatCells(cells: EurPerHourCell[]): EurPerHourCell[] {
  return cells
    .slice()
    .sort(
      (a, b) =>
        Number(a.shaved_down) - Number(b.shaved_down) ||
        (a.condition_score ?? 0) - (b.condition_score ?? 0),
    )
}

/** One plain sentence about the coat rows that have a rate. */
export function coatInsight(cells: EurPerHourCell[], minN: number, days: number): string {
  const ready = cells.filter((c) => c.eur_per_hour_inc_tip.value !== null)
  if (ready.length === 0) {
    return `Each coat condition needs ${minN} grooms in ${days} days before it shows a rate.`
  }
  // Rounded like the rows show them, so the sentence matches the numbers below it.
  const rate = (c: EurPerHourCell) => Math.round(c.eur_per_hour_inc_tip.value as number)
  if (ready.length === 1) {
    const c = ready[0]
    return `${capitalise(coatPhrase(c.condition_score, c.shaved_down))} earn ${formatMoney(rate(c))} an hour. The others are still filling up.`
  }
  const best = ready.reduce((x, y) => (rate(y) > rate(x) ? y : x))
  const worst = ready.reduce((x, y) => (rate(y) < rate(x) ? y : x))
  const gap = rate(best) - rate(worst)
  if (gap === 0) return 'Every coat with enough grooms earns about the same per hour.'
  return `${capitalise(coatPhrase(best.condition_score, best.shaved_down))} earn ${formatMoney(gap)} an hour more than ${coatPhrase(worst.condition_score, worst.shaved_down)}.`
}

// ---------------------------------------------------------------------------
// Time vs estimate
// ---------------------------------------------------------------------------

/** "1 in 4" from a share. */
function oneIn(share: number): string {
  return `1 in ${Math.max(1, Math.round(1 / share))}`
}

/**
 * What the spread means. The worst-case estimate is built to be beaten about
 * 1 in 10 times, so that's the yardstick.
 */
export function estimateInsight(b: EstimateBands, minN: number): string {
  if (!b.enough) return `Needs ${minN} grooms with an estimate before it says anything.`
  const past = b.past_p90 / b.n
  if (past > 0.15) {
    return `Estimates run short: ${oneIn(past)} grooms went past the worst case (it should be about 1 in 10).`
  }
  if (past < 0.05) {
    return 'Estimates are cautious: the worst case almost never happens, so they could be tighter.'
  }
  return 'Estimates are about right: roughly 1 in 10 grooms runs past the worst case, as intended.'
}

// ---------------------------------------------------------------------------
// Day strip
// ---------------------------------------------------------------------------

export type StripColumn = {
  key: string
  label: string
  minutes: number
  grooms: number
  /** Days in this column that went over the cap (on actual time). */
  overDays: number
  isToday: boolean
  isFuture: boolean
}

/** Mon–Sun, including days without grooms, so the week reads left to right. */
export function weekColumns(
  start: string,
  days: UtilizationDay[],
  capMinutes: number,
  today: string,
): StripColumn[] {
  const byDate = new Map(days.map((d) => [d.visit_date, d]))
  return Array.from({ length: 7 }, (_, i) => {
    const iso = toISODate(addDays(parseISODate(start), i))
    const d = byDate.get(iso)
    const minutes = d?.actual_minutes ?? 0
    return {
      key: iso,
      label: formatWeekday(iso).slice(0, 2),
      minutes,
      grooms: d?.n ?? 0,
      overDays: minutes > capMinutes ? 1 : 0,
      isToday: iso === today,
      isFuture: iso > today,
    }
  })
}

/**
 * Every Monday-based week of the month (clipped to it), grooms and minutes from
 * the API's weekly rows (#178), and days over the cap counted from daily rows.
 */
export function monthColumns(
  start: string,
  end: string,
  weeks: UtilizationWeek[],
  days: UtilizationDay[],
  capMinutes: number,
  today: string,
): StripColumn[] {
  const byWeek = new Map(weeks.map((w) => [w.week_start, w]))
  const cols: StripColumn[] = []
  for (let monday = mondayOf(parseISODate(start)); toISODate(monday) <= end; monday = addDays(monday, 7)) {
    const weekStart = toISODate(monday)
    const from = weekStart < start ? start : weekStart
    const sunday = toISODate(addDays(monday, 6))
    const to = sunday > end ? end : sunday
    const w = byWeek.get(weekStart)
    cols.push({
      key: weekStart,
      label: String(parseISODate(from).getDate()),
      minutes: w?.actual_minutes ?? 0,
      grooms: w?.n ?? 0,
      overDays: days.filter(
        (d) => d.visit_date >= from && d.visit_date <= to && d.actual_minutes > capMinutes,
      ).length,
      isToday: from <= today && today <= to,
      isFuture: from > today,
    })
  }
  return cols
}

// ---------------------------------------------------------------------------
// Milestones (all-time grooms)
// ---------------------------------------------------------------------------

const MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000]

export type Milestone = { previous: number; next: number; toGo: number; progress: number }

export function nextMilestone(count: number): Milestone {
  const next = MILESTONES.find((m) => m > count) ?? (Math.floor(count / 10000) + 1) * 10000
  const idx = MILESTONES.indexOf(next)
  const previous = idx > 0 ? MILESTONES[idx - 1] : idx === 0 ? 0 : next - 10000
  return {
    previous,
    next,
    toGo: next - count,
    progress: Math.min(1, Math.max(0, (count - previous) / (next - previous))),
  }
}

// ---------------------------------------------------------------------------
// Small-sample copy
// ---------------------------------------------------------------------------

/** "€42" or null while under MIN_N. */
export function rateText(mv: MetricValue): string | null {
  return mv.value === null ? null : formatMoney(mv.value)
}

// ---------------------------------------------------------------------------
// Rent (#229)
// ---------------------------------------------------------------------------

export type RentLine = {
  /** 0..1, how much of the month's rent the take-home has covered. */
  progress: number
  covered: boolean
  /** "November" */
  month: string
  /** "€840 of €2,000" or "covered on Nov 18" */
  main: string
  /** "€460 to go" or "€420 on top" */
  rest: string
}

/** What the rent bar says. The amounts all come from the API (metric_rent). */
export function rentLine(rent: RentMonth): RentLine {
  const covered = rent.covered_on !== null
  const month = parseISODate(rent.month_start).toLocaleDateString(undefined, { month: 'long' })
  const progress = rent.rent > 0 ? Math.min(1, rent.take_home / rent.rent) : 1
  if (covered) {
    return {
      progress: 1,
      covered,
      month,
      main: `covered on ${formatShortDate(rent.covered_on as string)}`,
      rest: `${formatMoney(Math.round(rent.take_home) - Math.round(rent.rent))} on top`,
    }
  }
  return {
    progress,
    covered,
    month,
    main: `${formatMoney(rent.take_home)} of ${formatMoney(rent.rent)}`,
    // From the rounded figures, so the two always add up on screen.
    rest: `${formatMoney(Math.round(rent.rent) - Math.round(rent.take_home))} to go`,
  }
}


/** All time: what's left of revenue after the rent paid since it started (#229). */
export type AfterRent = { since: string; paid: number; after: number }

export function afterRent(allTime: AllTimeOut): AfterRent | null {
  // Without VAT when the API sent it (#269), like the rest of Home.
  const after = allTime.after_rent_net ?? allTime.after_rent
  if (allTime.rent_since == null || allTime.rent_paid == null || after == null) {
    return null
  }
  const since = parseISODate(allTime.rent_since).toLocaleDateString(undefined, { month: 'short' })
  return { since, paid: allTime.rent_paid, after }
}
