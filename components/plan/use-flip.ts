import 'client-only'

import { useLayoutEffect, useRef, type RefObject } from 'react'
import { prefersReducedMotion } from '@dnd-kit/dom/utilities'

const ID = 'flip'

const at = (x: number, y: number) => `matrix(1, 0, 0, 1, ${x}, ${y})`

const parentOf = (el: HTMLElement) => el.parentElement?.closest<HTMLElement>('[data-flip]')

const flips = (root: HTMLElement | null) => [
  ...(root?.querySelectorAll<HTMLElement>('[data-flip]') ?? []),
]

const rects = (root: HTMLElement | null) =>
  new Map(
    flips(root).map((el) => [
      el.dataset.flip!,
      { rect: el.getBoundingClientRect(), parent: parentOf(el)?.dataset.flip },
    ]),
  )

// Slides each [data-flip] element under the root from where it was drawn when the returned measure
// ran to where the next render puts it. One that moved to another parent doesn't: a dragged card
// entering a meal in another row would slide in clipped by the strips.
// It animates `transform`, which no transition touches: a transition outranks an animation, so a
// card's hover lift sliding in would take over. dnd-kit, like mealBoxes, measures an element at a
// running animation's last matrix(), so drops are judged by where it slides to.
export function useFlip(root: RefObject<HTMLElement | null>) {
  const before = useRef<ReturnType<typeof rects> | null>(null)

  useLayoutEffect(() => {
    const from = before.current
    if (!from) return
    before.current = null
    if (prefersReducedMotion(window)) return
    const els = flips(root.current)
    for (const el of els) for (const a of el.getAnimations()) if (a.id === ID) a.cancel()
    const to = new Map(els.map((el) => [el, el.getBoundingClientRect()]))
    // An element inside a sliding one rides along, so it slides only by its move within it.
    const slide = (el: HTMLElement | null | undefined) => {
      const was = el && from.get(el.dataset.flip!)?.rect
      const now = el && to.get(el)
      return was && now ? [was.left - now.left, was.top - now.top] : [0, 0]
    }
    for (const el of els) {
      const parent = parentOf(el)
      if (from.get(el.dataset.flip!)?.parent !== parent?.dataset.flip) continue
      const [x, y] = slide(el)
      const [px, py] = slide(parent)
      const [dx, dy] = [x - px, y - py]
      if (!dx && !dy) continue
      el.animate(
        { transform: [at(dx, dy), at(0, 0)] },
        { id: ID, duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      )
    }
  })

  return () => void (before.current = rects(root.current))
}
