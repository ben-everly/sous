import { useEffect, useRef } from 'react'
import type { Slot } from '@/lib/plan/queries'

export function useCardFocus(moving: (id: string) => boolean) {
  // A keyboard drop remounts the card in its new meal, and again in its old one if the server
  // rejects the move, so focus follows the card until the move settles or the user acts again.
  const tracked = useRef<string | null>(null)
  useEffect(() => {
    const id = tracked.current
    if (!id) return
    const card = document.querySelector<HTMLElement>(`[data-slot-id="${id}"]`)
    if (card && document.activeElement === document.body) card.focus()
    if (!moving(id)) tracked.current = null
  })
  useEffect(() => {
    // Input on the card itself (a held key's repeat, a screen-reader modifier) keeps tracking it.
    const release = (e: Event) => {
      if ((e.target as HTMLElement).dataset?.slotId !== tracked.current) tracked.current = null
    }
    const events = ['pointerdown', 'keydown'] as const
    events.forEach((e) => addEventListener(e, release, true))
    return () => events.forEach((e) => removeEventListener(e, release, true))
  }, [])
  return {
    follow: (slot: Slot) => void (tracked.current = slot.id),
    clear: () => void (tracked.current = null),
  }
}
