import { fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Slot } from '@/lib/plan/queries'
import { useCardFocus } from './use-card-focus'

const slot = { id: 's1' } as Slot
let card: HTMLButtonElement
let other: HTMLButtonElement

beforeEach(() => {
  card = document.body.appendChild(document.createElement('button'))
  card.dataset.slotId = 's1'
  other = document.body.appendChild(document.createElement('button'))
})
afterEach(() => void (document.body.innerHTML = ''))

function setup(isMoving = true) {
  let busy = isMoving
  const hook = renderHook(() => useCardFocus(() => busy))
  return { ...hook, settle: () => void (busy = false) }
}

const link = (id: string) => {
  const el = document.body.appendChild(document.createElement('a'))
  el.href = '#'
  el.dataset.slotId = id
  return el
}

describe('useCardFocus', () => {
  it('focuses the followed card while nothing has focus', () => {
    const { result, rerender } = setup()
    result.current.follow(slot)
    rerender()
    expect(card).toHaveFocus()
  })

  it('leaves focus where the user put it', () => {
    const { result, rerender } = setup()
    result.current.follow(slot)
    other.focus()
    rerender()
    expect(other).toHaveFocus()
  })

  it.each(['pointerdown', 'keydown'])('stops following on %s off the card', (type) => {
    const { result, rerender } = setup()
    result.current.follow(slot)
    fireEvent(other, new Event(type, { bubbles: true }))
    rerender()
    expect(document.body).toHaveFocus()
  })

  it('keeps following on input from the card itself', () => {
    const { result, rerender } = setup()
    result.current.follow(slot)
    fireEvent.keyDown(card)
    rerender()
    expect(card).toHaveFocus()
  })

  it('stops following once the move has settled', () => {
    const { result, rerender, settle } = setup()
    result.current.follow(slot)
    settle()
    rerender()
    expect(card).toHaveFocus()
    card.blur()
    rerender()
    expect(document.body).toHaveFocus()
  })

  it('stops following on clear', () => {
    const { result, rerender } = setup()
    result.current.follow(slot)
    result.current.clear()
    rerender()
    expect(document.body).toHaveFocus()
  })

  describe('leave', () => {
    const meal = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `s${i + 1}`,
        date: '2026-10-16',
        meal_type: 'dinner',
      })) as Slot[]
    const add = () => {
      const el = document.body.appendChild(document.createElement('button'))
      el.dataset.addTo = '2026-10-16:dinner'
      return el
    }

    function left(n: number, index: number) {
      const slots = meal(n)
      const els = slots.map((s) => (s.id === 's1' ? card : link(s.id)))
      const hook = setup()
      hook.result.current.leave(slots[index], slots)
      const removed = els[index]
      return { ...hook, els, removed }
    }

    it('waits for the card to leave, then focuses the next recipe', () => {
      add()
      const { els, removed, rerender } = left(3, 1)
      rerender()
      expect(document.body).toHaveFocus()
      removed.remove()
      rerender()
      expect(els[2]).toHaveFocus()
    })

    it('focuses the previous recipe when the last one leaves', () => {
      add()
      const { els, removed, rerender } = left(3, 2)
      removed.remove()
      rerender()
      expect(els[1]).toHaveFocus()
    })

    it("focuses the meal's add button when its only recipe leaves", () => {
      const button = add()
      const { removed, rerender } = left(1, 0)
      removed.remove()
      rerender()
      expect(button).toHaveFocus()
    })

    it('stops tracking once the card has left', () => {
      const { els, removed, rerender } = left(2, 0)
      removed.remove()
      rerender()
      els[1].blur()
      rerender()
      expect(document.body).toHaveFocus()
    })

    it('leaves focus where the user put it', () => {
      const { removed, rerender } = left(2, 0)
      other.focus()
      removed.remove()
      rerender()
      expect(other).toHaveFocus()
    })

    it('stops on input elsewhere', () => {
      const { removed, rerender } = left(2, 0)
      fireEvent.keyDown(other)
      removed.remove()
      rerender()
      expect(document.body).toHaveFocus()
    })
    it('stops on any input, even on the card, so a failed remove stops tracking', () => {
      const { els, removed, rerender } = left(2, 0)
      fireEvent.keyDown(removed)
      removed.remove()
      rerender()
      expect(els[1]).not.toHaveFocus()
    })
  })

  describe('scroll', () => {
    it.each([
      ['pointerdown', [{ preventScroll: true }]],
      ['keydown', []],
    ])('follow after %s focuses with %j', (type, args) => {
      const spy = vi.spyOn(card, 'focus')
      const { result, rerender } = setup()
      fireEvent(card, new Event(type, { bubbles: true }))
      result.current.follow(slot)
      rerender()
      expect(spy).toHaveBeenCalledWith(...args)
    })

    it.each([
      ['pointerdown', [{ preventScroll: true }]],
      ['keydown', []],
    ])('leave after %s focuses with %j', (type, args) => {
      const next = link('s2')
      const spy = vi.spyOn(next, 'focus')
      const slots = [slot, { id: 's2' } as Slot]
      const { result, rerender } = setup()
      fireEvent(card, new Event(type, { bubbles: true }))
      result.current.leave(slot, slots)
      card.remove()
      rerender()
      expect(spy).toHaveBeenCalledWith(...args)
    })

    it('uses the kind of the input that made the call, not later input on the card', () => {
      const spy = vi.spyOn(card, 'focus')
      const { result, rerender } = setup()
      fireEvent.pointerDown(card)
      result.current.follow(slot)
      fireEvent.keyDown(card)
      rerender()
      expect(spy).toHaveBeenCalledWith({ preventScroll: true })
    })
  })
})
