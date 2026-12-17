import { useEffect, useRef } from 'react'
import type { Slot } from '@/lib/plan/queries'

type Tracked = { slot: Slot; pointer: boolean; siblings?: Slot[] }

const find = (id: string) => document.querySelector<HTMLElement>(`[data-slot-id="${id}"]`)

export function useCardFocus(moving: (id: string) => boolean) {
  // A keyboard drop remounts the card in its new meal, and again in its old one if the server
  // rejects the move, so focus follows the card until the move settles or the user acts again.
  // A remove isn't optimistic, so focus moves to a neighbour only once the card is gone.
  const tracked = useRef<Tracked | null>(null)
  // Pointer users shouldn't see the page jump to where focus lands.
  const pointer = useRef(false)
  useEffect(() => {
    const t = tracked.current
    if (!t) return
    const focus = (el: HTMLElement | null | undefined) =>
      el && (t.pointer ? el.focus({ preventScroll: true }) : el.focus())
    const card = find(t.slot.id)
    if (t.siblings) {
      if (card) return
      if (document.activeElement === document.body) {
        const i = t.siblings.findIndex((s) => s.id === t.slot.id)
        focus(
          [...t.siblings.slice(i + 1), ...t.siblings.slice(0, i).reverse()]
            .map((s) => find(s.id))
            .find(Boolean) ??
            document.querySelector<HTMLElement>(
              `[data-add-to="${t.slot.date}:${t.slot.meal_type}"]`,
            ),
        )
      }
      tracked.current = null
      return
    }
    if (card && document.activeElement === document.body) focus(card)
    if (!moving(t.slot.id)) tracked.current = null
  })
  useEffect(() => {
    // Input on a followed card (a held key's repeat, a screen-reader modifier) keeps tracking it.
    // A leave stops on any input, so a failed remove, whose card never goes, isn't tracked forever.
    const release = (e: Event) => {
      pointer.current = e.type === 'pointerdown'
      const t = tracked.current
      if (t?.siblings || (e.target as HTMLElement).dataset?.slotId !== t?.slot.id)
        tracked.current = null
    }
    const events = ['pointerdown', 'keydown'] as const
    events.forEach((e) => addEventListener(e, release, true))
    return () => events.forEach((e) => removeEventListener(e, release, true))
  }, [])
  return {
    follow: (slot: Slot) => void (tracked.current = { slot, pointer: pointer.current }),
    leave: (slot: Slot, siblings: Slot[]) =>
      void (tracked.current = { slot, pointer: pointer.current, siblings }),
    clear: () => void (tracked.current = null),
  }
}
