import { useEffect } from 'react'

export type QuickAddChoice = 'visit' | 'expense' | 'owner' | 'count'

const CHOICES: { value: QuickAddChoice; icon: string; title: string; hint: string }[] = [
  { value: 'visit', icon: '✂', title: 'New visit', hint: 'A groom: time, price, tip' },
  { value: 'expense', icon: '€', title: 'Expense', hint: 'Something paid for the salon' },
  { value: 'owner', icon: '⇄', title: 'Owner money', hint: 'Put money in or take it out' },
  { value: 'count', icon: '#', title: 'Count the cash', hint: 'Check the box against the books' },
]

/**
 * The ＋ menu: the things the groomer adds most, two taps from any screen.
 * A sheet above the bottom bar on a phone, a dropdown under "＋ New" on a
 * computer (books.css / nav.css).
 */
export function QuickAdd({
  onPick,
  onClose,
}: {
  onPick: (choice: QuickAddChoice) => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="quick-add-backdrop" onClick={onClose}>
      <div
        className="quick-add"
        role="menu"
        aria-label="Add"
        onClick={(e) => e.stopPropagation()}
      >
        {CHOICES.map((c, i) => (
          <button
            key={c.value}
            type="button"
            role="menuitem"
            className="quick-add-item"
            onClick={() => onPick(c.value)}
            autoFocus={i === 0}
          >
            <span className="quick-add-icon" aria-hidden>
              {c.icon}
            </span>
            <span className="quick-add-text">
              <span className="quick-add-title">{c.title}</span>
              <span className="quick-add-hint">{c.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
