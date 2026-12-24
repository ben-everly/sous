import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type * as React from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Place } from '@/lib/plan/move'
import type { Slot } from '@/lib/plan/queries'

const mocks = vi.hoisted(() => ({
  plan: vi.fn(),
  search: '',
  dragEnd: undefined as ((e: unknown, manager?: unknown) => void) | undefined,
  dragMove: undefined as ((e: unknown, manager: unknown) => void) | undefined,
  source: undefined as unknown,
  manager: undefined as unknown,
  pointed: vi.fn(),
}))

vi.mock('@dnd-kit/react', async (importActual) => {
  const actual = await importActual<typeof import('@dnd-kit/react')>()
  return {
    ...actual,
    useDragDropMonitor: (handlers: {
      onDragEnd: (e: unknown, manager?: unknown) => void
      onDragMove: (e: unknown, manager: unknown) => void
    }) => {
      mocks.dragEnd = handlers.onDragEnd
      mocks.dragMove = handlers.onDragMove
    },
    useDragDropManager: () => mocks.manager ?? actual.useDragDropManager(),
    useDragOperation: () => {
      const operation = actual.useDragOperation()
      return mocks.source ? { ...operation, source: mocks.source } : operation
    },
  }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(mocks.search) }))
vi.mock('./use-meal-plan', () => ({ useMealPlan: mocks.plan }))
vi.mock('./drop-spot', () => ({ pointerSpot: mocks.pointed }))
vi.mock('@/components/kitchens/current-kitchen', () => ({ useCurrentKitchen: () => 'k1' }))
vi.mock('./recipe-picker', async () => {
  const { PopoverContent } =
    await vi.importActual<typeof import('@/components/ui/popover')>('@/components/ui/popover')
  return {
    RecipePopoverContent: ({ onCloseAutoFocus }: { onCloseAutoFocus?: (e: Event) => void }) => (
      <PopoverContent onCloseAutoFocus={onCloseAutoFocus}>
        <input placeholder="Search recipes..." />
      </PopoverContent>
    ),
    RecipePicker: ({
      disabled,
      label,
      children,
    }: {
      disabled?: boolean
      label: string
      children?: React.ReactNode
    }) => (
      <button disabled={disabled} aria-label={label}>
        {children}
      </button>
    ),
  }
})

import { MealPlanner } from './meal-planner'
import { StepKeyboardSensor } from './step-keyboard-sensor'

const plan = (over = {}) =>
  mocks.plan.mockImplementation((_: string, start: string) => ({
    week: start,
    status: 'ready',
    stale: false,
    retry: vi.fn(),
    slotsFor: () => [] as Slot[],
    dayFull: () => false,
    add: vi.fn(),
    remove: vi.fn(),
    move: vi.fn(() => true),
    swap: vi.fn(),
    moving: () => false,
    placing: () => false,
    ...over,
  }))

const slot = (i: number): Slot => ({
  id: `s${i}`,
  kitchen_id: 'k1',
  date: '2026-10-16',
  meal_type: 'dinner',
  recipe_id: `r${i}`,
  position: 1,
  created_at: '2026-10-01T00:00:00Z',
  recipes: { id: `r${i}`, slug: `pie-${i}`, name: `Pie ${i}` },
})

beforeEach(() => {
  mocks.search = ''
  mocks.source = undefined
  mocks.manager = undefined
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 16, 12))
  plan()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('MealPlanner', () => {
  it('shows the skeleton while slots load', () => {
    plan({ status: 'loading' })
    render(<MealPlanner />)
    expect(screen.getByText('Loading plan')).toBeInTheDocument()
  })

  it('retries the plan on error', () => {
    const retry = vi.fn()
    plan({ status: 'error', retry })
    render(<MealPlanner />)
    screen.getByRole('button', { name: 'Try again' }).click()
    expect(retry).toHaveBeenCalled()
  })

  it('names the page in the server-rendered heading', () => {
    const html = renderToString(<MealPlanner />)
    expect(html).toMatch(/<h1[^>]*>.*Meal plan.*<\/h1>/)
    expect(html).not.toContain('<h2')
  })

  it('renders seven day headers with today marked', () => {
    render(<MealPlanner />)
    const heads = screen.getAllByRole('heading', { level: 2 })
    expect(heads).toHaveLength(7)
    expect(heads.map((h) => h.getAttribute('aria-current'))).toEqual([
      null,
      null,
      null,
      null,
      null,
      'date',
      null,
    ])
    expect(mocks.plan).toHaveBeenCalledWith('k1', '2026-10-11')
  })

  it('queries the week from ?week', () => {
    mocks.search = 'week=2026-10-25'
    render(<MealPlanner />)
    expect(mocks.plan).toHaveBeenCalledWith('k1', '2026-10-25')
  })

  it.each([
    ['2026-10-11', 'This week'],
    ['2026-10-18', 'Next week'],
    ['2026-10-04', 'Last week'],
  ])('headlines ?week=%s as %s with its range after it', (week, heading) => {
    mocks.search = `week=${week}`
    render(<MealPlanner />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      new RegExp(`^${heading} Oct`),
    )
  })

  it.each(['2026-10-25', '2026-10-14'])('uses the range as the h1 for ?week=%s', (week) => {
    mocks.search = `week=${week}`
    render(<MealPlanner />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Oct \d+\s*[–-]/)
  })

  it('shows the year for a week outside this year', () => {
    mocks.search = 'week=2025-12-28'
    render(<MealPlanner />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('2025')
  })

  describe('week navigation', () => {
    const push = vi.fn()
    beforeEach(() => void vi.spyOn(window.history, 'pushState').mockImplementation(push))
    afterEach(() => void vi.restoreAllMocks())
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

    it.each([
      ['Next week', '2026-10-28'],
      ['Previous week', '2026-10-14'],
    ])('%s pushes %s from a misaligned start', (name, week) => {
      mocks.search = 'week=2026-10-21'
      render(<MealPlanner />)
      click(name)
      expect(push).toHaveBeenCalledWith(null, '', `?week=${week}`)
    })

    it('Today pushes the aligned start and is disabled on it', () => {
      mocks.search = 'week=2026-10-21'
      render(<MealPlanner />)
      click('Today')
      expect(push).toHaveBeenCalledWith(null, '', '?week=2026-10-11')
      cleanup()
      mocks.search = 'week=2026-10-11'
      render(<MealPlanner />)
      expect(screen.getByRole('button', { name: 'Today' })).toBeDisabled()
    })

    it('disables Previous at 0001-01-01 and Next at 9999-12-25', () => {
      mocks.search = 'week=0001-01-01'
      render(<MealPlanner />)
      expect(screen.getByRole('button', { name: 'Previous week' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Next week' })).toBeEnabled()
      cleanup()
      mocks.search = 'week=9999-12-25'
      render(<MealPlanner />)
      expect(screen.getByRole('button', { name: 'Next week' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Previous week' })).toBeEnabled()
    })

    it('shows the nav while loading', () => {
      plan({ status: 'loading' })
      render(<MealPlanner />)
      expect(screen.getByRole('button', { name: 'Next week' })).toBeEnabled()
    })
  })

  describe('while the next week loads', () => {
    const old = (d: string, m: string) => (d === '2026-10-12' && m === 'dinner' ? [slot(1)] : [])

    it('keeps the previous week, inert, with a loading status', () => {
      const { container, rerender } = render(<MealPlanner />)
      const status = screen.getByRole('status')
      expect(status).toBeEmptyDOMElement()
      mocks.search = 'week=2026-10-18'
      plan({ stale: true, week: '2026-10-11', slotsFor: old })
      rerender(<MealPlanner />)
      expect(mocks.plan).toHaveBeenCalledWith('k1', '2026-10-18')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Next week')
      expect(screen.getByRole('status')).toBe(status)
      expect(status).toHaveTextContent('Loading week')
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('October 11')
      const grid = container.querySelector('[aria-busy="true"]')
      expect(grid).toHaveAttribute('inert')
      expect(grid).toContainElement(screen.getByRole('link', { name: 'Pie 1' }))
    })

    it('shows the new week and empties the status once fresh', () => {
      const { container, rerender } = render(<MealPlanner />)
      mocks.search = 'week=2026-10-18'
      plan({ stale: true, week: '2026-10-11', slotsFor: old })
      rerender(<MealPlanner />)
      plan({ stale: false })
      rerender(<MealPlanner />)
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
      expect(container.querySelector('[inert]')).toBeNull()
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('October 18')
      expect(screen.getAllByRole('button', { name: /^Add recipe to / })).toHaveLength(21)
    })
  })

  it('moves today at midnight but keeps the week it opened on', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 17, 23, 59, 30))
    mocks.search = 'week=2026-10-11'
    render(<MealPlanner />)
    act(() => void vi.advanceTimersByTime(60_000))

    const heads = screen.getAllByRole('heading', { level: 2 })
    expect(heads.at(-1)).toHaveTextContent('October 17')
    expect(heads.filter((h) => h.hasAttribute('aria-current'))).toEqual([])
  })

  it('labels a full day once, beside its date', () => {
    plan({ dayFull: (date: string) => date === '2026-10-14' })
    render(<MealPlanner />)
    const [label] = screen.getAllByText('Day full')
    expect(screen.getAllByText('Day full')).toHaveLength(1)
    expect(label.closest('section')).toHaveTextContent('Wednesday')
    expect(screen.getByRole('heading', { name: /Wednesday.*day full/i })).toBeTruthy()
  })

  it.each([
    ['another day', '2026-10-14', 2],
    ['the same day', '2026-10-16', 1],
  ])('badges a full day once while a card from %s is dragged', (_, full, count) => {
    plan({ dayFull: (date: string) => date === full })
    mocks.source = { data: { slot: slot(1) } }
    render(<MealPlanner />)
    expect(screen.getAllByText('Day full')).toHaveLength(count)
  })

  it('gives every meal an add button', () => {
    render(<MealPlanner />)
    expect(screen.getAllByRole('button', { name: /^Add recipe to / })).toHaveLength(21)
    expect(screen.getByRole('button', { name: 'Add recipe to Sunday breakfast' })).toBeTruthy()
  })

  const weeks: [string, string, number][] = [
    ['the current week', '', 5],
    ['a past week', 'week=2026-10-04', 7],
    ['a future week', 'week=2026-10-25', 0],
  ]
  it.each(
    (['ready', 'loading'] as const).flatMap((status) =>
      weeks.map(([week, search, count]) => [week, status, search, count] as const),
    ),
  )('mutes the past dates of %s while %s', (_, status, search, count) => {
    mocks.search = search
    plan({ status })
    const { container } = render(<MealPlanner />)
    expect(container.querySelectorAll('section[data-past]')).toHaveLength(count)
  })

  it.each([
    ['left', -400],
    ['right', 400],
  ])('scrolls a day %s by most of its width', (side, left) => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500)
    const scrollBy = vi.fn()
    Element.prototype.scrollBy = scrollBy
    render(<MealPlanner />)
    fireEvent.click(screen.getAllByLabelText(`Scroll ${side}`)[0])
    expect(scrollBy).toHaveBeenCalledWith({ left, behavior: 'smooth' })
  })

  it('keeps a draggable card a link to the recipe', async () => {
    plan({
      slotsFor: (d: string, m: string) => (d === '2026-10-16' && m === 'dinner' ? [slot(1)] : []),
    })
    render(<MealPlanner />)
    const link = screen.getByRole('link', { name: 'Pie 1' })
    await waitFor(() => expect(link).toHaveAttribute('aria-roledescription', 'draggable link'))
    expect(link).toHaveAttribute('role', 'link')
  })

  const openFromMenu = (item: string, overrides = {}) => {
    plan({
      ...overrides,
      slotsFor: (d: string, m: string) => (d === '2026-10-16' && m === 'dinner' ? [slot(1)] : []),
    })
    const { rerender } = render(<MealPlanner />)
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'Options for Pie 1 in Friday dinner' }),
      { button: 0, ctrlKey: false },
    )
    fireEvent.click(screen.getByRole('menuitem', { name: item }))
    return rerender
  }

  describe('move panel', () => {
    const open = (move = vi.fn()) => ({ move, rerender: openFromMenu('Move to…', { move }) })

    it('opens from the card menu', async () => {
      open()
      expect(await screen.findByRole('dialog', { name: 'Move Pie 1' })).toBeInTheDocument()
    })

    it('moves to the picked meal and closes', async () => {
      const { move } = open()
      fireEvent.click(await screen.findByRole('button', { name: 'Saturday lunch' }))
      expect(move).toHaveBeenCalledWith(slot(1), {
        date: '2026-10-17',
        mealType: 'lunch',
        index: 0,
      })
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      await waitFor(() => expect(screen.getByRole('link', { name: 'Pie 1' })).toHaveFocus())
    })

    it.each([
      ['Escape', () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })],
      [
        'the current meal',
        () => fireEvent.click(screen.getByRole('button', { name: 'Friday dinner' })),
      ],
    ])('returns focus to the card menu on closing with %s', async (_, close) => {
      open()
      await screen.findByRole('dialog')
      close()
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Options for Pie 1 in Friday dinner' }),
        ).toHaveFocus(),
      )
    })

    it('closes when the week changes', async () => {
      const { rerender } = open()
      await screen.findByRole('dialog')
      mocks.search = 'week=2026-10-04'
      rerender(<MealPlanner />)
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    })

    it('closes when its recipe leaves the week', async () => {
      const { rerender } = open()
      await screen.findByRole('dialog')
      plan()
      rerender(<MealPlanner />)
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    })

    it('follows its recipe when it moves within the week', async () => {
      const { rerender } = open()
      await screen.findByRole('dialog')
      const moved = { ...slot(1), date: '2026-10-17', meal_type: 'lunch' as const }
      plan({
        slotsFor: (d: string, m: string) => (d === moved.date && m === 'lunch' ? [moved] : []),
      })
      rerender(<MealPlanner />)
      expect(screen.getByRole('button', { name: 'Saturday lunch' })).toHaveAttribute(
        'aria-current',
        'true',
      )
    })
  })

  describe('swap picker', () => {
    const open = () => openFromMenu('Swap for…')

    it('returns focus to the card menu on Escape', async () => {
      open()
      await screen.findByPlaceholderText('Search recipes...')
      fireEvent.keyDown(screen.getByPlaceholderText('Search recipes...'), { key: 'Escape' })
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Options for Pie 1 in Friday dinner' }),
        ).toHaveFocus(),
      )
    })

    it('leaves focus on the control a click outside moved it to', async () => {
      open()
      await screen.findByPlaceholderText('Search recipes...')
      const other = screen.getByRole('button', { name: 'Add recipe to Friday lunch' })
      fireEvent.pointerDown(other)
      act(() => other.focus())
      await waitFor(() =>
        expect(screen.queryByPlaceholderText('Search recipes...')).not.toBeInTheDocument(),
      )
      expect(other).toHaveFocus()
    })
  })

  describe('drag end', () => {
    const tart = { ...slot(2), meal_type: 'lunch' as const }
    const pie = { ...slot(3), date: '2026-10-17', meal_type: 'lunch' as const }
    const slots: Record<string, Slot[]> = {
      '2026-10-16:dinner': [slot(1), slot(4)],
      '2026-10-16:lunch': [tart],
      '2026-10-17:lunch': [pie, { ...slot(1), id: 's5', date: '2026-10-17', meal_type: 'lunch' }],
    }
    const setup = (placing?: (id: string) => boolean) => {
      const move = vi.fn(() => true)
      plan({
        move,
        slotsFor: (d: string, m: string) => slots[`${d}:${m}`] ?? [],
        ...(placing && { placing }),
      })
      render(<MealPlanner />)
      return move
    }
    const source = { id: 's1', data: { slot: slot(1) } }
    const meal = (id: string) => {
      const [date, mealType] = id.split(':')
      return { id, data: { date, mealType } }
    }
    const card = (s: Slot, index: number) => ({
      id: s.id,
      group: `${s.date}:${s.meal_type}`,
      index,
      data: { slot: s },
    })
    // Moves the pointer to where the hit-test finds this spot.
    const point = (spot: Place | null | undefined, src: object = source) => {
      mocks.pointed.mockReturnValue(spot)
      act(() =>
        mocks.dragMove!({ operation: { source: src, position: { current: { x: 0, y: 0 } } } }, {}),
      )
    }
    const drop = (target: object | null, activatorEvent?: Event) =>
      act(() => mocks.dragEnd!({ canceled: false, operation: { source, target, activatorEvent } }))
    // Cards in page order, a drag's ghost marked.
    const names = () =>
      [...document.querySelectorAll<HTMLElement>('li[data-flip]')].map((li) =>
        li.dataset.flip === 'ghost'
          ? `ghost ${li.textContent}`
          : li.querySelector('a')!.textContent,
      )

    it('moves to the spot under the pointer', () => {
      const move = setup()
      point({ date: '2026-10-16', mealType: 'lunch', index: 1 })
      drop(null)
      expect(move).toHaveBeenCalledWith(slot(1), {
        id: 's1',
        date: '2026-10-16',
        mealType: 'lunch',
        index: 1,
      })
    })

    it('reorders within its meal', () => {
      const move = setup()
      point({ date: '2026-10-16', mealType: 'dinner', index: 1 })
      drop(null)
      expect(move).toHaveBeenCalledWith(slot(1), expect.objectContaining({ index: 1 }))
    })

    it('shows a ghost at its drop spot while the card waits at the end of its own meal', () => {
      setup()
      expect(names()).toEqual(['Pie 2', 'Pie 1', 'Pie 4', 'Pie 3', 'Pie 1'])
      point({ date: '2026-10-16', mealType: 'lunch', index: 0 })
      expect(names()).toEqual(['ghost Pie 1', 'Pie 2', 'Pie 4', 'Pie 1', 'Pie 3', 'Pie 1'])
    })

    it('reorders the card itself within its own meal', () => {
      setup()
      point({ date: '2026-10-16', mealType: 'dinner', index: 1 })
      expect(names()).toEqual(['Pie 2', 'Pie 4', 'Pie 1', 'Pie 3', 'Pie 1'])
    })

    it('keeps the spot while the pointer is between meals', () => {
      const move = setup()
      point({ date: '2026-10-16', mealType: 'lunch', index: 0 })
      point(undefined)
      expect(names()).toEqual(['ghost Pie 1', 'Pie 2', 'Pie 4', 'Pie 1', 'Pie 3', 'Pie 1'])
      drop(null)
      expect(move).toHaveBeenCalledWith(slot(1), expect.objectContaining({ mealType: 'lunch' }))
    })

    it.each([
      ['a refused meal', { date: '2026-10-17', mealType: 'lunch' as const, index: 0 }],
      ['no meal', null],
    ])('draws the card at home over %s, and drops nothing there', (_, spot) => {
      const move = setup()
      const home = names()
      point({ date: '2026-10-16', mealType: 'lunch', index: 0 })
      expect(names()).not.toEqual(home)
      point(spot)
      expect(names()).toEqual(home)
      drop(null)
      expect(move).not.toHaveBeenCalled()
    })

    it('takes the spot under a still pointer again as the meals scroll under it', async () => {
      mocks.source = source
      mocks.manager = { dragOperation: { source, position: { current: { x: 3, y: 4 } } } }
      setup()

      fireEvent.scroll(document.body)

      await waitFor(() =>
        expect(mocks.pointed).toHaveBeenCalledWith(
          { x: 3, y: 4 },
          mocks.manager,
          slot(1),
          expect.anything(),
          null,
        ),
      )
    })

    it('drops at the spot under the release, which can beat the last move', () => {
      const move = setup()
      point({ date: '2026-10-16', mealType: 'lunch', index: 0 })
      mocks.pointed.mockReturnValue({ date: '2026-10-16', mealType: 'lunch', index: 1 })
      const nativeEvent = new PointerEvent('pointerup', { clientX: 7, clientY: 8 })
      act(() =>
        mocks.dragEnd!({ canceled: false, nativeEvent, operation: { source, target: null } }, {}),
      )
      expect(mocks.pointed).toHaveBeenLastCalledWith(
        { x: 7, y: 8 },
        {},
        slot(1),
        expect.anything(),
        expect.objectContaining({ index: 0 }),
      )
      expect(move).toHaveBeenCalledWith(slot(1), expect.objectContaining({ index: 1 }))
    })

    it('leaves a placed drop to the plan when the card moves again', () => {
      let busy = false
      plan({
        slotsFor: (d: string, m: string) => slots[`${d}:${m}`] ?? [],
        placing: (id: string) => busy && id === 's1',
      })
      const { rerender } = render(<MealPlanner />)
      const home = names()
      point({ date: '2026-10-16', mealType: 'lunch', index: 0 })
      busy = true
      drop(null)
      expect(names()).not.toEqual(home)
      busy = false
      rerender(<MealPlanner />)
      busy = true
      rerender(<MealPlanner />)
      expect(names()).toEqual(home)
    })

    it('draws a refused move back at home', () => {
      plan({
        slotsFor: (d: string, m: string) => slots[`${d}:${m}`] ?? [],
        move: vi.fn(() => false),
        placing: (id: string) => id === 's1',
      })
      render(<MealPlanner />)
      const home = names()
      point({ date: '2026-10-16', mealType: 'lunch', index: 0 })
      drop(null)
      expect(names()).toEqual(home)
    })

    it("gives a new drag no hysteresis from an earlier drop's landing spot", () => {
      setup((id) => id === 's1')
      point({ date: '2026-10-16', mealType: 'lunch', index: 0 })
      drop(null)
      point(undefined)
      expect(mocks.pointed).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.anything(),
        slot(1),
        expect.anything(),
        null,
      )
    })

    it("keeps an earlier drop's card in place while another card is dragged", () => {
      setup((id) => id === 's1')
      point({ date: '2026-10-16', mealType: 'lunch', index: 0 })
      drop(null)
      point(
        { date: '2026-10-17', mealType: 'lunch', index: 1 },
        { id: 's4', data: { slot: slot(4) } },
      )
      expect(names()).toEqual(['Pie 1', 'Pie 2', 'Pie 4', 'Pie 3', 'ghost Pie 4', 'Pie 1'])
    })

    it('drops nothing where the card started', () => {
      const move = setup()
      point({ date: '2026-10-16', mealType: 'dinner', index: 0 })
      drop(null)
      expect(move).not.toHaveBeenCalled()
    })

    describe('by keyboard', () => {
      const keydown = new KeyboardEvent('keydown')
      const link = () => screen.getAllByRole('link', { name: 'Pie 1' })[0]
      const step = (place: Place) => {
        vi.spyOn(StepKeyboardSensor, 'placeOf').mockReturnValue(place)
        act(() => mocks.dragMove!({ operation: { source, activatorEvent: keydown } }, {}))
      }

      it('drops at the place it was stepped to, whatever the target', () => {
        const move = setup()
        step({ date: '2026-10-16', mealType: 'lunch', index: 0 })
        drop(meal('2026-10-17:dinner'), keydown)
        expect(move).toHaveBeenCalledWith(slot(1), {
          id: 's1',
          date: '2026-10-16',
          mealType: 'lunch',
          index: 0,
        })
      })

      it('reorders within its own meal', () => {
        const move = setup()
        step({ date: '2026-10-16', mealType: 'dinner', index: 1 })
        expect(names()).toEqual(['Pie 2', 'Pie 4', 'Pie 1', 'Pie 3', 'Pie 1'])
        drop(card(slot(4), 0), keydown)
        expect(move).toHaveBeenCalledWith(slot(1), expect.objectContaining({ index: 1 }))
      })

      it('draws the card at home over a refused meal, and drops nothing there', () => {
        const move = setup()
        const home = names()
        step({ date: '2026-10-16', mealType: 'lunch', index: 0 })
        step({ date: '2026-10-17', mealType: 'lunch', index: 1 })
        expect(names()).toEqual(home)
        drop(card(pie, 0), keydown)
        expect(move).not.toHaveBeenCalled()
      })

      it('keeps focus on the card it moves into another meal', () => {
        setup()
        link().focus()
        step({ date: '2026-10-16', mealType: 'lunch', index: 0 })
        expect(link()).toHaveFocus()
      })

      it('keeps focus on the card when cancelled after a step into another meal', () => {
        setup()
        step({ date: '2026-10-16', mealType: 'lunch', index: 0 })
        link().focus()
        act(() =>
          mocks.dragEnd!({
            canceled: true,
            operation: { source, target: null, activatorEvent: keydown },
          }),
        )
        expect(link()).toHaveFocus()
      })

      it('drops nothing before its first step', () => {
        const move = setup()
        drop(meal('2026-10-17:dinner'), keydown)
        expect(move).not.toHaveBeenCalled()
      })

      it('drops nothing before its first step, after an earlier drop', () => {
        const move = setup()
        point({ date: '2026-10-16', mealType: 'lunch', index: 0 })
        drop(null)
        drop(meal('2026-10-17:dinner'), keydown)
        expect(move).toHaveBeenCalledOnce()
      })
    })
  })
})
