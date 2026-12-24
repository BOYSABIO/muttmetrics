/**
 * The calendar's arithmetic: wall-clock times as minutes after midnight, what
 * state a booking is in, and where its block goes in the week. No React.
 */

import type { Booking, BookingPet } from './api'
import { addDays, firstOfMonth, lastOfMonth, mondayOf, parseISODate, toISODate } from './dates'

/** "10:30" → 630 */
export function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/** 630 → "10:30" */
export function toTime(minutes: number): string {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** 150 → "2 h 30", 120 → "2 h", 45 → "45 min" */
export function formatLength(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`
}

export function endOf(booking: { start_time: string; minutes: number }): number {
  return toMinutes(booking.start_time) + booking.minutes
}

/** "10:00–12:30" */
export function timeRange(booking: { start_time: string; minutes: number }): string {
  return `${booking.start_time}–${toTime(endOf(booking))}`
}

/** "Bella", "Bella & Max", "Bella, Max & Rex" */
export function petNames(pets: { name: string }[]): string {
  const names = pets.map((p) => p.name)
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`
}

/** What the page says after saving one. */
export function savedLine(b: Booking): string {
  return `Saved: ${petNames(b.pets)}, ${timeRange(b)}`
}

/**
 * - `open`: still to come, or going on today
 * - `late`: its day has passed and a groom isn't logged
 * - `done`: every pet is groomed
 * - `off`: cancelled, or nobody came
 */
export type BookingState = 'open' | 'late' | 'done' | 'off'

export function stateOf(booking: Booking, today: string): BookingState {
  if (booking.status !== 'booked') return 'off'
  if (booking.pets.every((p) => p.visit_id !== null)) return 'done'
  return booking.day < today ? 'late' : 'open'
}

/**
 * The colours a booking wears everywhere (calendar.css): green at the salon,
 * blue somewhere else, grey done, clay not logged, an outline when it's off.
 */
export function tintOf(booking: Booking, today: string): string {
  return `cal-tint is-${stateOf(booking, today)}${booking.away ? ' is-away' : ''}`
}

/** The word for a state, where a colour alone wouldn't say it. '' = nothing to say. */
export function stateLabel(booking: Booking, today: string): string {
  const state = stateOf(booking, today)
  if (state === 'done') return 'Done'
  if (state === 'late') return 'Not logged'
  if (state === 'off') return booking.status === 'cancelled' ? 'Cancelled' : "Didn't show up"
  return ''
}

/** The pets with a note for this groom. A groomed pet's note is about the next one. */
export function petsWithNote(booking: Booking): BookingPet[] {
  if (booking.status !== 'booked') return []
  return booking.pets.filter((p) => p.visit_id === null && p.next_time_note !== null)
}

/** "Full groom", "Full groom, Bath" */
export function serviceNames(booking: Booking): string {
  return [...new Set(booking.pets.map((p) => p.service_name).filter(Boolean))].join(', ')
}

/** "At a client's home", or that it's away at all. '' at the salon. */
export function placeLabel(booking: { away: boolean; place: string | null }): string {
  if (!booking.away) return ''
  return booking.place ?? 'Not at the salon'
}

/** Bookings still standing whose times cut into this one. */
export function overlapping(
  start: number,
  minutes: number,
  others: Booking[],
  self: number | null,
): Booking[] {
  return others.filter(
    (b) =>
      b.booking_id !== self &&
      b.status === 'booked' &&
      toMinutes(b.start_time) < start + minutes &&
      endOf(b) > start,
  )
}

/** After the last booking of the day, else nine: a start to change, not a rule. */
export function nextFreeStart(day: Booking[]): string {
  const ends = day.filter((b) => b.status === 'booked').map(endOf)
  if (ends.length === 0) return '09:00'
  // Up to the next five minutes.
  return toTime(Math.ceil(Math.max(...ends) / 5) * 5)
}

export type Block = { booking: Booking; top: number; height: number; lane: number; lanes: number }

/**
 * One day's blocks. Bookings at the same time share the width; a called-off one
 * steps aside when somebody else took the slot.
 */
export function layoutDay(bookings: Booking[], firstMinute: number): Block[] {
  const shown = bookings
    .filter(
      (b) =>
        b.status === 'booked' ||
        overlapping(toMinutes(b.start_time), b.minutes, bookings, b.booking_id).length === 0,
    )
    .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time))

  const blocks: Block[] = []
  let cluster: Block[] = []
  let clusterEnd = -1
  const close = (): void => {
    const lanes = Math.max(0, ...cluster.map((b) => b.lane)) + 1
    for (const b of cluster) b.lanes = lanes
    blocks.push(...cluster)
    cluster = []
  }
  for (const booking of shown) {
    const start = toMinutes(booking.start_time)
    if (start >= clusterEnd && cluster.length > 0) close()
    const taken = new Set(
      cluster.filter((b) => endOf(b.booking) > start).map((b) => b.lane),
    )
    let lane = 0
    while (taken.has(lane)) lane += 1
    cluster.push({ booking, top: start - firstMinute, height: booking.minutes, lane, lanes: 1 })
    clusterEnd = Math.max(clusterEnd, endOf(booking))
  }
  if (cluster.length > 0) close()
  return blocks
}

/** The hours to draw: the working day, stretched to fit what's booked. */
export function hoursShown(bookings: Booking[]): { first: number; last: number } {
  const starts = bookings.map((b) => Math.floor(toMinutes(b.start_time) / 60))
  const ends = bookings.map((b) => Math.ceil(endOf(b) / 60))
  return { first: Math.min(8, ...starts), last: Math.min(24, Math.max(19, ...ends)) }
}

/** Work booked, in minutes; what was called off doesn't count. */
export function bookedMinutes(bookings: Booking[]): number {
  return bookings.filter((b) => b.status === 'booked').reduce((sum, b) => sum + b.minutes, 0)
}

/** "2 grooms · 3 h 15": pets, not bookings, because that's the work. */
export function daySummary(bookings: Booking[]): string {
  const pets = bookings
    .filter((b) => b.status === 'booked')
    .reduce((sum, b) => sum + b.pets.length, 0)
  if (pets === 0) return ''
  return `${pets} ${pets === 1 ? 'groom' : 'grooms'} · ${formatLength(bookedMinutes(bookings))}`
}

export type CalendarMode = 'week' | 'month'

/** What the calendar shows: the week or the month around a day. */
export type CalendarView = { mode: CalendarMode; day: string }

/** First and last day on the page. A month comes as whole weeks. */
export function daysShown({ mode, day }: CalendarView): { start: string; end: string } {
  const d = parseISODate(day)
  const start = mondayOf(mode === 'week' ? d : firstOfMonth(d))
  const end = addDays(mondayOf(mode === 'week' ? d : lastOfMonth(d)), 6)
  return { start: toISODate(start), end: toISODate(end) }
}

const MODE_KEY = 'muttmetrics.calendarMode'

/** Week or month, as he left it on this device. */
export function readCalendarMode(): CalendarMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'month' ? 'month' : 'week'
  } catch {
    return 'week' // private mode / blocked storage
  }
}

export function writeCalendarMode(mode: CalendarMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode)
  } catch {
    /* it just isn't remembered */
  }
}
