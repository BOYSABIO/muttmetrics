/**
 * Display logic for the Money tab (#268). Every amount and rule comes from the
 * API; this module only formats, groups what was saved together into one card,
 * and previews VAT while typing (the server works it out again on save).
 */

import type {
  LedgerEntry,
  MoneyAccount,
  NoReceiptReason,
  DocumentRef,
  VatRate,
} from './api'
import { parseMoney } from './money'

export const VAT_RATES: VatRate[] = [19, 7, 0]

export const PAID_WITH_LABEL: Record<MoneyAccount, string> = {
  cash: 'Cash box',
  bank: 'Bank',
  owner: 'Own money',
}

export const NO_RECEIPT_LABEL: Record<NoReceiptReason, string> = {
  not_given: 'Self-made receipt (shop gave none)',
  lost: 'Self-made receipt (receipt lost)',
  later: 'Receipt to follow',
  self_made: 'Self-made receipt',
}

/** For the list, where why there's none is a tap away. */
export function receiptTag(reason: NoReceiptReason): string {
  return reason === 'later' ? 'Receipt to follow' : 'Self-made receipt'
}

/** No receipt at all: the entry is a self-made receipt, saved without VAT. */
export const SELF_MADE_REASONS: NoReceiptReason[] = ['not_given', 'lost', 'self_made']

/** "€11.90": money in the books always shows its cents. */
export function euroCents(n: number): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(n)
    .replace('-', '−') // a real minus, like every other amount
}

/** VAT contained in a gross amount, as the server works it out (half up). */
export function vatPreview(gross: number, rate: number): number {
  if (rate === 0) return 0
  return Math.round(((gross * rate) / (100 + rate)) * 100 + Number.EPSILON) / 100
}

/** A typed amount, or null when it isn't one yet. Accepts "11,90". */
export function amountOf(text: string): number | null {
  const n = parseMoney(text)
  return n === null || Number.isNaN(n) || n <= 0 ? null : n
}

/** "2026-12-14" → "Mon, 14 Dec" (this year) or "14 Dec 2025". */
export function dayLabel(iso: string, thisYear: number): string {
  const d = new Date(`${iso}T00:00:00`)
  return d.toLocaleDateString(undefined, {
    weekday: d.getFullYear() === thisYear ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === thisYear ? undefined : 'numeric',
  })
}

export type GroupKind = 'expense' | 'income' | 'owner_in' | 'owner_out' | 'cash' | 'correction'

/** Everything saved together, shown as one card. */
export type EntryGroup = {
  key: string
  kind: GroupKind
  happenedOn: string
  enteredAt: string
  entries: LedgerEntry[]
  /** The rows that carry the money (expense lines, or the owner entry). */
  main: LedgerEntry[]
  title: string
  /** One line under the title on a phone: what for · category. */
  detail: string
  /** The same, split for the computer's table columns. */
  note: string
  category: string
  amount: number
  vat: number
  direction: 'in' | 'out'
  /** The paper behind it: our filing number and its photos (expenses only). */
  document: DocumentRef | null
  missingReceipt: NoReceiptReason | null
  /** This group was cancelled by a correction. */
  corrected: boolean
  /** For a correction: why. */
  reason: string | null
  /** Paid from the owner's own money: the amount recorded as put in. */
  ownMoney: number | null
}

function sum(entries: LedgerEntry[], pick: (e: LedgerEntry) => string): number {
  return entries.reduce((total, e) => total + Number(pick(e)), 0)
}

/** Entries (newest first) → cards, in the same order. */
export function groupEntries(entries: LedgerEntry[]): EntryGroup[] {
  const order: string[] = []
  const byKey = new Map<string, LedgerEntry[]>()
  for (const e of entries) {
    if (!byKey.has(e.group_key)) {
      byKey.set(e.group_key, [])
      order.push(e.group_key)
    }
    byKey.get(e.group_key)!.push(e)
  }
  return order.map((key) => toGroup(key, byKey.get(key)!.sort((a, b) => a.entry_id - b.entry_id)))
}

function toGroup(key: string, entries: LedgerEntry[]): EntryGroup {
  const first = entries[0]
  const isCorrection = entries.every((e) => e.reverses_id !== null)
  const expenses = entries.filter((e) => e.kind === 'expense')
  const incomes = entries.filter((e) => e.kind === 'income')
  const main = expenses.length > 0 ? expenses : entries
  const document = main.find((e) => e.document !== null)?.document ?? null
  const hasFile = (document?.files.length ?? 0) > 0
  const base = {
    key,
    happenedOn: first.happened_on,
    enteredAt: first.entered_at,
    entries,
    main,
    amount: sum(main, (e) => e.gross),
    vat: sum(main, (e) => e.vat_amount),
    direction: main[0].direction,
    document,
    corrected: entries.some((e) => e.reversed_by !== null),
    reason: isCorrection ? first.reason : null,
    ownMoney:
      expenses.length > 0
        ? sum(
            entries.filter((e) => e.kind === 'owner_contribution'),
            (e) => e.gross,
          ) || null
        : null,
  }

  if (isCorrection) {
    const what =
      expenses.length > 0
        ? (first.counterparty ?? 'Expense')
        : incomes.length > 0
          ? (first.visit_label ?? 'Groom')
          : ownerTitle(first, true)
    return {
      ...base,
      kind: 'correction',
      title: `Correction: ${what}`,
      detail: first.reason ?? '',
      note: first.reason ?? '',
      category: '',
      missingReceipt: null,
    }
  }
  if (expenses.length > 0) {
    return {
      ...base,
      kind: 'expense',
      title: first.counterparty ?? 'Expense',
      detail: [first.note, first.category_name].filter(Boolean).join(' · '),
      note: first.note ?? '',
      category: first.category_name ?? '',
      // A cancelled expense isn't waiting for a receipt any more.
      missingReceipt: !hasFile && !base.corrected ? first.no_receipt_reason : null,
    }
  }
  if (incomes.length > 0) {
    const price = incomes.find((e) => e.category_name === 'Grooming')
    const tip = incomes.find((e) => e.category_name === 'Tips')
    const parts = [
      price ? euroCents(Number(price.gross)) : null,
      tip ? `${euroCents(Number(tip.gross))} tip` : null,
    ].filter(Boolean)
    // Only what the amount beside it doesn't say: the tip inside it, and a
    // card payment (cash is the usual case).
    const detail = [
      tip ? parts.join(' + ') : null,
      first.account === 'bank' ? 'Card' : null,
    ]
      .filter(Boolean)
      .join(' · ')
    return {
      ...base,
      kind: 'income',
      title: first.visit_label ?? 'Groom',
      detail,
      note: detail,
      category: 'Grooming',
      missingReceipt: null,
    }
  }
  if (first.kind === 'opening' || first.kind === 'cash_difference') {
    const title =
      first.kind === 'opening'
        ? 'Starting cash'
        : first.direction === 'in'
          ? 'Cash count: more than expected'
          : 'Cash count: less than expected'
    return {
      ...base,
      kind: 'cash',
      title,
      detail: first.note ?? '',
      note: first.note ?? '',
      category: 'Cash box',
      missingReceipt: null,
    }
  }
  // The cash box is the usual place; only another one is worth saying.
  const where = [first.account === 'cash' ? null : PAID_WITH_LABEL[first.account], first.note]
    .filter(Boolean)
    .join(' · ')
  return {
    ...base,
    kind: first.direction === 'in' ? 'owner_in' : 'owner_out',
    title: ownerTitle(first, false),
    detail: where,
    note: where,
    category: 'Owner money',
    missingReceipt: null,
  }
}

function ownerTitle(e: LedgerEntry, cancelled: boolean): string {
  if (e.kind === 'owner_contribution') return cancelled ? 'Owner money in' : 'Owner put money in'
  if (e.kind === 'owner_draw') return cancelled ? 'Owner money out' : 'Owner took money out'
  return e.kind
}

/** Days between when it happened and when it was entered (0 = same day). */
export function daysLate(group: EntryGroup): number {
  const happened = new Date(`${group.happenedOn}T00:00:00`).getTime()
  const entered = new Date(group.enteredAt)
  entered.setHours(0, 0, 0, 0)
  return Math.max(0, Math.round((entered.getTime() - happened) / 86_400_000))
}
