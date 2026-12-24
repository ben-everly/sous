import { describe, expect, it } from 'vitest'
import { spotAt, type MealBox } from './drop-spot'

// Two meals in a row and one in the row below. Cards are 100 wide, 10 apart, from x = 20 of a meal.
const meal = (mealType: 'lunch' | 'dinner', left: number, top: number, cards = true): MealBox => ({
  date: top ? '2026-01-06' : '2026-01-05',
  mealType,
  box: { left, right: left + 400, top, bottom: top + 80 },
  row: { left: -40, right: 840 },
  first: cards ? left + 20 : undefined,
  pitch: 110,
  gap: 10,
})
const meals = [meal('lunch', 0, 0), meal('dinner', 420, 0), meal('lunch', 0, 100)]
const at = (x: number, y: number, last: Parameters<typeof spotAt>[2] = null, count = () => 3) =>
  spotAt({ x, y }, meals, last, count)

describe('spotAt', () => {
  it('takes the slot under the pointer', () => {
    expect(at(30, 40)).toEqual({ date: '2026-01-05', mealType: 'lunch', index: 0 })
    expect(at(150, 40)).toEqual({ date: '2026-01-05', mealType: 'lunch', index: 1 })
    expect(at(450, 40)).toEqual({ date: '2026-01-05', mealType: 'dinner', index: 0 })
    expect(at(150, 140)).toEqual({ date: '2026-01-06', mealType: 'lunch', index: 1 })
  })

  it("puts the card first over the meal's label, and last past its cards", () => {
    expect(at(5, 40)?.index).toBe(0)
    expect(at(390, 40)?.index).toBe(3)
    expect(at(390, 40, null, () => 1)?.index).toBe(1)
  })

  it('puts the card first in a meal with no cards', () => {
    const empty = [meal('lunch', 0, 0, false)]
    expect(spotAt({ x: 200, y: 40 }, empty, null, () => 0)?.index).toBe(0)
  })

  it("keeps the last spot between meals, and drops it off the planner's rows", () => {
    expect(at(410, 40)).toBeUndefined()
    expect(at(150, 90)).toBeUndefined()
    expect(at(150, -5)).toBeNull()
    expect(at(150, 200)).toBeNull()
    expect(at(-5, 40)).toBeUndefined()
    expect(at(830, 40)).toBeUndefined()
    expect(at(-45, 40)).toBeNull()
    expect(at(845, 40)).toBeNull()
  })

  it('holds the slot the card is in until the pointer is well past its edge', () => {
    const last = { date: '2026-01-05', mealType: 'lunch' as const, index: 1 }
    // Slot 1 ends halfway through the gap after it, at x = 235.
    expect(at(238, 40, last)?.index).toBe(1)
    expect(at(250, 40, last)?.index).toBe(2)
    expect(at(238, 40)?.index).toBe(2)
    // The hold is only within the meal the card is in.
    expect(at(238, 140, last)?.index).toBe(2)
  })
})
