import { fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
})
