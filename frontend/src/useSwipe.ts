import { useRef, type TouchEvent } from 'react'

/** A sideways swipe this long, and mostly sideways, turns the page. */
const SWIPE_PX = 70

/** Touch handlers for a list that turns with a swipe: 1 is forward, -1 back. */
export function useSwipe(onStep: (step: 1 | -1) => void): {
  onTouchStart: (e: TouchEvent) => void
  onTouchEnd: (e: TouchEvent) => void
} {
  const from = useRef<{ x: number; y: number } | null>(null)
  return {
    onTouchStart: (e) => {
      from.current =
        e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
    },
    onTouchEnd: (e) => {
      const start = from.current
      from.current = null
      if (start === null) return
      const dx = e.changedTouches[0].clientX - start.x
      const dy = e.changedTouches[0].clientY - start.y
      if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > 2 * Math.abs(dy)) onStep(dx < 0 ? 1 : -1)
    },
  }
}
