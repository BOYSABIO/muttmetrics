import { formatShortDate, formatWeekday } from './dates'
import { IconPlus } from './ui'

/** The ＋ on a day in the calendar. */
export function AddBooking({ day, onAdd }: { day: string; onAdd: (day: string) => void }) {
  return (
    <button
      type="button"
      className="cal-add"
      aria-label={`New booking on ${formatWeekday(day)} ${formatShortDate(day)}`}
      onClick={(e) => {
        e.stopPropagation()
        onAdd(day)
      }}
    >
      <IconPlus size={16} />
    </button>
  )
}
