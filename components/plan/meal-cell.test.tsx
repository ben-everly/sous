import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Slot } from '@/lib/plan/queries'

vi.mock('./recipe-picker', () => ({
  RecipePicker: ({
    disabled,
    label,
    onPick,
    children,
  }: {
    disabled?: boolean
    label: string
    onPick: (recipe: { id: string; slug: string; name: string }) => void
    children?: React.ReactNode
  }) => (
    <button
      disabled={disabled}
      aria-label={label}
      onClick={() => onPick({ id: 'r9', slug: 'pie', name: 'Pie' })}
    >
      {children}
    </button>
  ),
}))

vi.mock('./swap-picker', () => ({
  SwapPicker: ({
    open,
    planned,
    onPick,
    children,
  }: {
    open: boolean
    planned: string[]
    onPick: (recipe: { id: string; slug: string; name: string }) => void
    children: React.ReactNode
  }) => (
    <>
      {children}
      {open && (
        <button
          data-planned={planned.join()}
          onClick={() => onPick({ id: 'r9', slug: 'pie', name: 'Pie' })}
        >
          Swap picker
        </button>
      )}
    </>
  ),
}))

const dnd = vi.hoisted(() => ({
  over: false,
  source: undefined as unknown,
  sortable: vi.fn<
    (input: { id: string; index: number; group: string; disabled?: boolean }) => {
      ref: () => void
      handleRef: () => void
    }
  >(() => ({ ref: () => {}, handleRef: () => {} })),
}))
vi.mock('@dnd-kit/react', () => ({
  useDroppable: () => ({ ref: () => {}, isDropTarget: dnd.over }),
  useDragOperation: () => ({ source: dnd.source }),
}))
vi.mock('@dnd-kit/react/sortable', () => ({
  useSortable: dnd.sortable,
}))

import { MealCell } from './meal-cell'

const slot = (i: number): Slot => ({
  id: `s${i}`,
  kitchen_id: 'k',
  date: '2026-10-18',
  meal_type: 'dinner',
  recipe_id: `r${i}`,
  position: 1,
  created_at: '2026-10-01T00:00:00Z',
  recipes: { id: `r${i}`, slug: `pie-${i}`, name: `Pie ${i}` },
})

const props = (slots: Slot[] = [], over = {}) => ({
  date: '2026-10-18',
  mealType: 'dinner' as const,
  slots,
  week: slots,
  onAdd: vi.fn(),
  full: false,
  onRemove: vi.fn(),
  onMove: vi.fn(),
  onSwap: vi.fn(),
  moving: () => false,
  ...over,
})
const setup = (slots: Slot[] = [], over = {}) => {
  const p = props(slots, over)
  render(<MealCell {...p} />)
  return p
}

afterEach(() => {
  dnd.sortable.mockClear()
  cleanup()
  dnd.over = false
  dnd.source = undefined
})

describe('MealCell drop reasons', () => {
  const drag = (s: Slot) => {
    dnd.over = true
    dnd.source = { data: { slot: s } }
  }
  const other = { ...slot(1), date: '2026-10-17' }

  it('says the meal already has the recipe', () => {
    drag(other)
    setup([slot(1)])
    expect(screen.getByText('Already in this meal')).toBeInTheDocument()
  })

  it('dims a full day without a badge of its own', () => {
    drag({ ...other, recipe_id: 'r7' })
    setup([slot(1)], { week: Array.from({ length: 100 }, (_, i) => ({ ...slot(i + 20) })) })
    expect(screen.queryByText('Day full')).toBeNull()
    expect(screen.getByText('dinner').className).toContain('opacity-40')
  })

  it("leaves a full day's reason to the day, even when the meal has the recipe", () => {
    drag(other)
    const week = [slot(1), ...Array.from({ length: 99 }, (_, i) => slot(i + 20))]
    setup([slot(1)], { full: true, week })
    expect(screen.queryByText('Already in this meal')).toBeNull()
  })

  it.each([
    ['same meal', slot(1)],
    ['open meal', { ...other, recipe_id: 'r7' }],
  ])('shows no reason for %s', (_, s) => {
    drag(s)
    setup([slot(1)])
    expect(screen.queryByText(/Already in|Day full/)).toBeNull()
  })

  it('shows the reason for the whole drag, before the meal is hovered', () => {
    dnd.source = { data: { slot: other } }
    setup([slot(1)])
    expect(screen.getByText('Already in this meal')).toBeInTheDocument()
  })

  it('keeps the not-allowed cursor on a refused meal while a card in it is the target', () => {
    dnd.source = { data: { slot: other } }
    setup([slot(1)])
    expect(screen.getByText('dinner').parentElement!.className).toContain(
      ':has([data-drop-target]))]:cursor-not-allowed!',
    )
  })

  it('shows no reason when nothing is dragged', () => {
    setup([slot(1)])
    expect(screen.queryByText('Already in this meal')).toBeNull()
  })
})

describe('MealCell sorting', () => {
  it("sorts each card by its place in the meal's group", () => {
    setup([slot(1), slot(2)])
    expect(dnd.sortable).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's1', index: 0, group: '2026-10-18:dinner' }),
    )
    expect(dnd.sortable).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's2', index: 1, group: '2026-10-18:dinner' }),
    )
  })

  it("keeps an empty meal's add button while a card is over it", () => {
    dnd.over = true
    dnd.source = { data: { slot: { ...slot(1), date: '2026-10-17' } } }
    setup([])
    expect(screen.getByRole('button', { name: 'Add recipe to Sunday dinner' })).toBeEnabled()
  })
})

describe('MealCell', () => {
  it('shows an add button when empty and adds the picked recipe', () => {
    const p = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Add recipe to Sunday dinner' }))
    expect(p.onAdd).toHaveBeenCalledWith('r9')
  })

  it('keeps focus on add when the first recipe lands', () => {
    const p = props()
    const { rerender } = render(<MealCell {...p} />)
    const add = screen.getByRole('button', { name: 'Add recipe to Sunday dinner' })
    add.focus()
    rerender(<MealCell {...p} slots={[slot(1)]} />)
    expect(document.activeElement).toBe(add)
  })

  it('links slots to the recipe page', () => {
    setup([slot(1)])
    expect(screen.getByRole('link', { name: 'Pie 1' }).getAttribute('href')).toBe('/recipes/pie-1')
  })

  it("can't pick up a card while its move is pending", () => {
    setup([slot(1), slot(2)], { moving: (id: string) => id === 's1' })
    expect(dnd.sortable).toHaveBeenCalledWith(expect.objectContaining({ id: 's1', disabled: true }))
    expect(dnd.sortable).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's2', disabled: false }),
    )
  })

  const menu = () =>
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Options for Pie 1 in Sunday dinner' }),
      { button: 0, ctrlKey: false },
    )

  it('removes without confirmation', () => {
    const p = setup([slot(1)])
    menu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }))
    expect(p.onRemove).toHaveBeenCalledWith(slot(1))
  })

  it('opens the move panel for the recipe', () => {
    const p = setup([slot(1)])
    menu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move to…' }))
    expect(p.onMove).toHaveBeenCalledWith(slot(1))
  })

  it("can't move a recipe again while its move is pending", () => {
    setup([slot(1)], { moving: (id: string) => id === 's1' })
    menu()
    expect(screen.getByRole('menuitem', { name: 'Move to…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('lists Swap for… between Move to… and Remove', () => {
    setup([slot(1)])
    menu()
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      'Move to…',
      'Swap for…',
      'Remove',
    ])
  })

  it("can't swap a recipe while its change is pending", () => {
    setup([slot(1)], { moving: (id: string) => id === 's1' })
    menu()
    expect(screen.getByRole('menuitem', { name: 'Swap for…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('opens the swap picker on a full day, where add is gone, and swaps the picked hit', async () => {
    const p = setup([slot(1), slot(2)], { full: true })
    expect(screen.queryByRole('button', { name: /add/i })).toBeNull()
    menu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Swap for…' }))
    const picker = await screen.findByRole('button', { name: 'Swap picker' })
    expect(picker).toHaveAttribute('data-planned', 'r1,r2')
    fireEvent.click(picker)
    expect(p.onSwap).toHaveBeenCalledWith(slot(1), { id: 'r9', slug: 'pie', name: 'Pie' })
  })

  it('keeps add enabled when the day has room', () => {
    setup([slot(1)])
    expect(
      screen.getByRole('button', { name: 'Add recipe to Sunday dinner' }).hasAttribute('disabled'),
    ).toBe(false)
    expect(screen.queryByText('Day full (100 max)')).toBeNull()
  })

  it('drops add when the day is full', () => {
    setup([slot(1)], { full: true })
    expect(screen.queryByRole('button', { name: /add/i })).toBeNull()
    expect(screen.queryByText(/Day full/)).toBeNull()
  })

  it("disables an empty meal's add when the day is full", () => {
    setup([], { full: true })
    expect(
      screen
        .getByRole('button', { name: "Day full, can't add to Sunday dinner" })
        .hasAttribute('disabled'),
    ).toBe(true)
    expect(screen.queryByText(/Day full/)).toBeNull()
  })
})
