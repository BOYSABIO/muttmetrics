import { useEffect } from 'react'

/**
 * Half-typed changes, known to the whole app. A page says when it has some;
 * Back, the tabs, ＋ New and closing the browser tab all ask before they go.
 */
const open = new Set<symbol>()

/** Tell the app this page has unsaved changes (or doesn't, any more). */
export function useUnsaved(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return
    const id = Symbol('unsaved')
    open.add(id)
    const warn = (e: BeforeUnloadEvent): void => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => {
      open.delete(id)
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])
}

/** True when there's nothing to lose, or the groomer says to leave anyway. */
export function okToLeave(): boolean {
  return open.size === 0 || window.confirm('Leave without saving your changes?')
}
