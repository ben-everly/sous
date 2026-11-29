import { describe, expect, it } from 'vitest'
import { moveBlock } from './move'
import type { Slot } from './queries'
import { MAX_SLOTS_PER_DAY, type MealType } from './week'

const slot = (id: string, date: string, meal_type: MealType, recipe_id = id) =>
  ({ id, date, meal_type, recipe_id }) as Slot

const mine = slot('a', '2026-01-05', 'lunch', 'r1')

describe('moveBlock', () => {
  it('blocks the slot own meal', () => {
    expect(moveBlock(mine, '2026-01-05', 'lunch', [mine])).toBe('same-meal')
  })

  it('blocks a meal already holding the recipe', () => {
    const week = [mine, slot('b', '2026-01-06', 'dinner', 'r1')]
    expect(moveBlock(mine, '2026-01-06', 'dinner', week)).toBe('in-meal')
  })

  it('blocks another full day', () => {
    const full = Array.from({ length: MAX_SLOTS_PER_DAY }, (_, i) =>
      slot(`f${i}`, '2026-01-06', 'breakfast'),
    )
    expect(moveBlock(mine, '2026-01-06', 'dinner', [mine, ...full])).toBe('day-full')
  })

  it('allows a same-day move onto a full day', () => {
    const full = Array.from({ length: MAX_SLOTS_PER_DAY - 1 }, (_, i) =>
      slot(`f${i}`, '2026-01-05', 'breakfast'),
    )
    expect(moveBlock(mine, '2026-01-05', 'dinner', [mine, ...full])).toBeNull()
  })

  it('allows a free meal', () => {
    const week = [mine, slot('b', '2026-01-06', 'dinner', 'r2')]
    expect(moveBlock(mine, '2026-01-06', 'dinner', week)).toBeNull()
  })
})
