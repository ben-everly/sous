import { focusManager } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeWrapper } from '@/test/query-wrapper'
import { mockSupabase, resetMockSupabase } from '@/test/supabase-mock'
import { mockToast } from '@/test/toast-mock'
import type { Slot } from '@/lib/plan/queries'
import { MAX_SLOTS_PER_DAY, type MealType } from '@/lib/plan/week'
import { useMealPlan } from './use-meal-plan'

vi.mock('sonner')
vi.mock('@/lib/supabase/client')

const FROM = '2026-10-11'
const TO = '2026-10-17'

let seq = 0
const slot = (date: string, meal_type: MealType, over: Partial<Slot> = {}): Slot => {
  const n = ++seq
  return {
    id: `s${n}`,
    kitchen_id: 'k1',
    date,
    meal_type,
    recipe_id: `r${n}`,
    position: 1,
    created_at: `2026-10-10T00:00:${String(n).padStart(2, '0')}Z`,
    recipes: { id: `r${n}`, slug: `recipe-${n}`, name: `Recipe ${n}` },
    ...over,
  }
}

const PREFETCHES = 2
const gets = () => mockSupabase.requestSpy.mock.calls.filter(([m]) => m === 'GET').length

const render = async (until: 'ready' | 'error' = 'ready') => {
  const { queryClient, wrapper } = makeWrapper()
  const hook = renderHook((p) => useMealPlan(p.kitchenId, p.start), {
    wrapper,
    initialProps: { kitchenId: 'k1', start: FROM },
  })
  await waitFor(() => expect(hook.result.current.status).toBe(until))
  await waitFor(() => expect(gets()).toBe(1 + PREFETCHES))
  return { ...hook, queryClient }
}

// An empty later week, so an Undo runs after the planner has left the slot's week.
const leaveWeek = async (hook: Awaited<ReturnType<typeof render>>) => {
  mockSupabase.results.select = { data: [], error: null }
  hook.rerender({ kitchenId: 'k1', start: '2026-11-01' })
  await waitFor(() => expect(hook.result.current.week).toBe('2026-11-01'))
}

// Unmount earlier tests' hooks so their clients don't answer this test's focus events.
afterEach(cleanup)
afterEach(() => focusManager.setFocused(undefined))

beforeEach(() => {
  seq = 0
  vi.resetAllMocks()
  resetMockSupabase()
})

describe('useMealPlan', () => {
  it("reads the kitchen's slots from the first date to the last", async () => {
    await render()
    const [, url] = mockSupabase.requestSpy.mock.calls.find(([m]) => m === 'GET')!
    expect(url.pathname).toMatch(/\/meal_plan_slots$/)
    expect(url.searchParams.get('kitchen_id')).toBe('eq.k1')
    expect(url.searchParams.getAll('date')).toEqual([`gte.${FROM}`, `lte.${TO}`])
  })

  it('surfaces error status when the read fails', async () => {
    mockSupabase.results.select = { data: null, error: { message: 'offline' } }
    await render('error')
  })

  it('prefetches the weeks on either side', async () => {
    await render()
    const ranges = mockSupabase.requestSpy.mock.calls
      .filter(([m]) => m === 'GET')
      .map(([, url]) => url.searchParams.getAll('date'))
    expect(ranges).toEqual(
      expect.arrayContaining([
        ['gte.2026-10-04', 'lte.2026-10-10'],
        ['gte.2026-10-18', 'lte.2026-10-24'],
      ]),
    )
  })

  it('moving to the next week reads only the newly adjacent week', async () => {
    const hook = await render()
    const before = gets()

    hook.rerender({ kitchenId: 'k1', start: '2026-10-18' })

    await waitFor(() => expect(gets()).toBe(before + 1))
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect(gets()).toBe(before + 1)
    const [, url] = mockSupabase.requestSpy.mock.calls.filter(([m]) => m === 'GET').at(-1)!
    expect(url.searchParams.getAll('date')).toEqual(['gte.2026-10-25', 'lte.2026-10-31'])
  })

  it('keeps the previous week, flagged stale, until the new range resolves', async () => {
    const a = slot('2026-10-12', 'dinner')
    mockSupabase.results.select = { data: [a], error: null }
    const hook = await render()
    expect(hook.result.current.stale).toBe(false)
    const b = slot('2026-10-26', 'dinner')
    mockSupabase.results.select = { data: [b], error: null }
    let release: (() => void) | undefined
    mockSupabase.requestSpy.mockImplementationOnce(() => new Promise<void>((r) => (release = r)))

    hook.rerender({ kitchenId: 'k1', start: '2026-10-25' })

    expect(hook.result.current.stale).toBe(true)
    expect(hook.result.current.week).toBe(FROM)
    expect(hook.result.current.status).toBe('ready')
    expect(hook.result.current.slotsFor('2026-10-12', 'dinner')).toEqual([a])
    await waitFor(() => expect(release).toBeDefined())
    release?.()
    await waitFor(() => expect(hook.result.current.stale).toBe(false))
    expect(hook.result.current.week).toBe('2026-10-25')
    expect(hook.result.current.slotsFor('2026-10-26', 'dinner')).toEqual([b])
    expect(hook.result.current.slotsFor('2026-10-12', 'dinner')).toEqual([])
  })

  it('names the week whose data is shown after a failed read', async () => {
    const hook = await render()
    mockSupabase.results.select = { data: null, error: { message: 'offline' } }
    hook.rerender({ kitchenId: 'k1', start: '2026-10-25' })
    await waitFor(() => expect(hook.result.current.status).toBe('error'))
    mockSupabase.requestSpy.mockImplementation(() => new Promise<void>(() => {}))

    hook.rerender({ kitchenId: 'k1', start: '2026-11-01' })

    expect(hook.result.current.stale).toBe(true)
    expect(hook.result.current.week).toBe(FROM)
  })

  it.each([
    ['planned week', () => [slot('2026-10-12', 'dinner')]],
    ['empty week', () => []],
  ])("loads afresh instead of showing another kitchen's %s", async (_, rows) => {
    mockSupabase.results.select = { data: rows(), error: null }
    const hook = await render()
    mockSupabase.requestSpy.mockImplementation(() => new Promise<void>(() => {}))

    hook.rerender({ kitchenId: 'k2', start: FROM })

    expect(hook.result.current.status).toBe('loading')
    expect(hook.result.current.stale).toBe(false)
  })

  it.each([
    ['the next week', ['2026-10-18']],
    ['an off-locale week', ['2026-10-18', '2026-10-14']],
  ])("an undo from %s outlives the removal's refetch still in flight", async (_, weeks) => {
    const a = slot('2026-10-12', 'dinner')
    mockSupabase.results.select = { data: [a], error: null }
    const hook = await render()
    mockSupabase.results.delete = { data: [a], error: null }
    mockSupabase.results.select = { data: [], error: null }
    const gates: Array<() => void> = []
    mockSupabase.requestSpy.mockImplementation((m, url) =>
      m === 'GET' && url.searchParams.getAll('date')[0] === `gte.${FROM}`
        ? new Promise<void>((r) => gates.push(r))
        : undefined,
    )

    act(() => hook.result.current.remove(a))
    await waitFor(() => expect(gates).toHaveLength(1))
    weeks.forEach((start) => hook.rerender({ kitchenId: 'k1', start }))
    mockSupabase.results.insert = { data: [a], error: null }
    mockSupabase.results.select = { data: [a], error: null }
    act(() => mockToast.mock.calls[0][1].action.onClick())
    await waitFor(() => expect(hook.queryClient.isMutating()).toBe(0))
    gates.reverse().forEach((open) => open())
    await waitFor(() => expect(hook.queryClient.isFetching()).toBe(0))

    hook.rerender({ kitchenId: 'k1', start: FROM })
    expect(hook.result.current.slotsFor(a.date, 'dinner')).toEqual([a])
  })

  it("a write leaves another week's prefetch in flight", async () => {
    const hook = await render()
    const ahead = (url: URL) => url.searchParams.getAll('date')[0] === 'gte.2026-10-25'
    let release: (() => void) | undefined
    mockSupabase.requestSpy.mockImplementation((m, url) =>
      m === 'GET' && ahead(url) ? new Promise<void>((r) => (release = r)) : undefined,
    )
    hook.rerender({ kitchenId: 'k1', start: '2026-10-18' })
    await waitFor(() => expect(release).toBeDefined())

    act(() => hook.result.current.add('2026-10-19', 'dinner', 'r1'))
    await waitFor(() => expect(hook.queryClient.isMutating()).toBe(0))
    release?.()
    await waitFor(() => expect(hook.queryClient.isFetching()).toBe(0))
    hook.rerender({ kitchenId: 'k1', start: '2026-10-25' })

    expect(hook.result.current.stale).toBe(false)
    const reads = mockSupabase.requestSpy.mock.calls.filter(([m, url]) => m === 'GET' && ahead(url))
    expect(reads).toHaveLength(1)
  })

  it('groups slots by meal in query order', async () => {
    const a = slot('2026-10-12', 'dinner')
    const b = slot('2026-10-12', 'lunch')
    const c = slot('2026-10-12', 'dinner')
    const d = slot('2026-10-13', 'dinner')
    mockSupabase.results.select = { data: [a, b, c, d], error: null }
    const { result } = await render()
    expect(result.current.slotsFor('2026-10-12', 'dinner')).toEqual([a, c])
    expect(result.current.slotsFor('2026-10-12', 'lunch')).toEqual([b])
    expect(result.current.slotsFor('2026-10-13', 'dinner')).toEqual([d])
    expect(result.current.slotsFor('2026-10-14', 'breakfast')).toEqual([])
  })

  it('marks a day full at MAX_SLOTS_PER_DAY slots across meals', async () => {
    const meals = ['breakfast', 'lunch', 'dinner'] as const
    mockSupabase.results.select = {
      data: [
        ...Array.from({ length: MAX_SLOTS_PER_DAY }, (_, i) => slot('2026-10-12', meals[i % 3])),
        ...Array.from({ length: MAX_SLOTS_PER_DAY - 1 }, () => slot('2026-10-13', 'dinner')),
      ],
      error: null,
    }
    const { result } = await render()
    expect(result.current.dayFull('2026-10-12')).toBe(true)
    expect(result.current.dayFull('2026-10-13')).toBe(false)
  })

  it('add upserts ignoring duplicates, shows the slot, then refetches once', async () => {
    const { result } = await render()
    const added = slot('2026-10-14', 'lunch', {
      recipe_id: 'r9',
      recipes: { id: 'r9', slug: 'soup', name: 'Soup' },
    })
    mockSupabase.results.insert = { data: [added], error: null }
    mockSupabase.results.select = { data: [added], error: null }
    const before = gets()

    act(() => result.current.add('2026-10-14', 'lunch', 'r9'))

    await waitFor(() => expect(result.current.slotsFor('2026-10-14', 'lunch')).toEqual([added]))
    const [rows, { prefer, onConflict }] = mockSupabase.upsertSpy.mock.calls[0]
    expect(rows).toEqual([
      { kitchen_id: 'k1', date: '2026-10-14', meal_type: 'lunch', recipe_id: 'r9' },
    ])
    expect(onConflict).toBe('kitchen_id,date,meal_type,recipe_id')
    expect(prefer).toContain('resolution=ignore-duplicates')
    expect(result.current.slotsFor('2026-10-14', 'lunch')[0].recipes.name).toBe('Soup')
    await waitFor(() => expect(gets()).toBe(before + 1))
    expect(mockToast.error).not.toHaveBeenCalled()
  })

  it('a duplicate add (zero rows) is a silent success that refetches a slot another client added', async () => {
    const { result } = await render()
    const elsewhere = slot('2026-10-14', 'lunch')
    mockSupabase.results.insert = { data: [], error: null }
    mockSupabase.results.select = { data: [elsewhere], error: null }

    act(() => result.current.add('2026-10-14', 'lunch', elsewhere.recipe_id))

    await waitFor(() => expect(result.current.slotsFor('2026-10-14', 'lunch')).toEqual([elsewhere]))
    expect(mockToast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['SC002', "This kitchen's meal plan is full."],
    ['SC003', 'This day is full.'],
    ['23514', "Couldn't update the plan. Try again."],
  ])('an add rejected with %s toasts %j', async (code, message) => {
    const { result } = await render()
    mockSupabase.results.insert = { data: null, error: { code, message: 'rejected' } }

    act(() => result.current.add('2026-10-14', 'lunch', 'r9'))

    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith(message))
  })

  it('an add rejected at the slot limit is not reported', async () => {
    const { result } = await render()
    mockSupabase.results.insert = { data: null, error: { code: 'SC002', message: 'full' } }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

    act(() => result.current.add('2026-10-14', 'lunch', 'r9'))

    await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('remove drops the slot', async () => {
    const a = slot('2026-10-12', 'dinner')
    const b = slot('2026-10-12', 'dinner')
    mockSupabase.results.select = { data: [a, b], error: null }
    const { result } = await render()
    mockSupabase.results.delete = { data: [a], error: null }
    mockSupabase.results.select = { data: [b], error: null }

    act(() => result.current.remove(a))

    await waitFor(() => expect(result.current.slotsFor('2026-10-12', 'dinner')).toEqual([b]))
    const [, url] = mockSupabase.requestSpy.mock.calls.find(([m]) => m === 'DELETE')!
    expect(url.searchParams.get('id')).toBe(`in.(${a.id})`)
    expect(mockToast.error).not.toHaveBeenCalled()
  })

  it('remove offers an undo that re-adds the recipe, then moves it back to its spot', async () => {
    const a = slot('2026-10-12', 'dinner', { position: 1 })
    const x = slot('2026-10-12', 'dinner', { position: 3 })
    const b = slot('2026-10-12', 'dinner', { position: 4 })
    mockSupabase.results.select = { data: [a, x, b], error: null }
    const { result } = await render()
    mockSupabase.results.delete = { data: [x], error: null }
    mockSupabase.results.select = { data: [a, b], error: null }

    act(() => result.current.remove(x))

    await waitFor(() => expect(mockToast).toHaveBeenCalled())
    const [message, opts] = mockToast.mock.calls[0]
    expect(message).toBe(`Removed "${x.recipes.name}" from Monday dinner`)
    mockSupabase.results.insert = { data: [{ ...x, id: 'back', position: 5 }], error: null }
    act(() => opts.action.onClick())
    await waitFor(() =>
      expect(mockSupabase.rpcSpy).toHaveBeenCalledWith('move_slot', {
        id: 'back',
        date: '2026-10-12',
        meal_type: 'dinner',
        index: 1,
      }),
    )
    const [rows] = mockSupabase.upsertSpy.mock.calls[0]
    expect(rows).toEqual([
      { kitchen_id: 'k1', date: '2026-10-12', meal_type: 'dinner', recipe_id: x.recipe_id },
    ])
  })

  it("a failed undo from another week puts the re-added slot at its meal's end", async () => {
    const a = slot('2026-10-12', 'dinner', { position: 1 })
    const x = slot('2026-10-12', 'dinner', { position: 3 })
    const b = slot('2026-10-12', 'dinner', { position: 4 })
    mockSupabase.results.select = { data: [a, x, b], error: null }
    const hook = await render()
    mockSupabase.results.delete = { data: [x], error: null }
    mockSupabase.results.select = { data: [a, b], error: null }
    act(() => hook.result.current.remove(x))
    await waitFor(() => expect(mockToast).toHaveBeenCalled())
    await waitFor(() => expect(hook.queryClient.isMutating()).toBe(0))
    await leaveWeek(hook)
    const back = { ...x, id: 'back', position: 5 }
    mockSupabase.results.insert = { data: [back], error: null }
    mockSupabase.results.rpc = { data: null, error: { code: 'SC003', message: 'day full' } }
    mockSupabase.requestSpy.mockImplementation((m) =>
      m === 'GET' ? new Promise<void>(() => {}) : undefined,
    )

    act(() => mockToast.mock.calls[0][1].action.onClick())
    await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
    hook.rerender({ kitchenId: 'k1', start: FROM })

    expect(hook.result.current.slotsFor('2026-10-12', 'dinner')).toEqual([a, b, back])
  })

  it('two undos in flight together each move their recipe back', async () => {
    const x = slot('2026-10-12', 'dinner', { position: 1 })
    const y = slot('2026-10-12', 'dinner', { position: 2 })
    const b = slot('2026-10-12', 'dinner', { position: 3 })
    mockSupabase.results.select = { data: [x, y, b], error: null }
    const { result } = await render()
    mockSupabase.results.delete = { data: [x], error: null }
    mockSupabase.results.select = { data: [y, b], error: null }
    act(() => result.current.remove(x))
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1))
    mockSupabase.results.delete = { data: [y], error: null }
    mockSupabase.results.select = { data: [b], error: null }
    act(() => result.current.remove(y))
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(2))

    const open: (() => void)[] = []
    mockSupabase.upsertSpy.mockImplementation(() => new Promise<void>((r) => open.push(r)))
    act(() => mockToast.mock.calls[0][1].action.onClick())
    act(() => mockToast.mock.calls[1][1].action.onClick())
    await waitFor(() => expect(open).toHaveLength(2))

    mockSupabase.results.insert = { data: [{ ...x, id: 'x-back', position: 4 }], error: null }
    open[0]()
    await waitFor(() =>
      expect(mockSupabase.rpcSpy).toHaveBeenCalledWith(
        'move_slot',
        expect.objectContaining({ id: 'x-back', index: 0 }),
      ),
    )
    mockSupabase.results.insert = { data: [{ ...y, id: 'y-back', position: 5 }], error: null }
    open[1]()
    await waitFor(() =>
      expect(mockSupabase.rpcSpy).toHaveBeenCalledWith(
        'move_slot',
        expect.objectContaining({ id: 'y-back', index: 0 }),
      ),
    )
  })

  it('an undo after switching kitchens re-adds the slot to its own kitchen', async () => {
    const a = slot('2026-10-12', 'dinner')
    mockSupabase.results.select = { data: [a], error: null }
    const hook = await render()
    mockSupabase.results.delete = { data: [a], error: null }
    mockSupabase.results.select = { data: [], error: null }

    let open!: () => void
    mockSupabase.requestSpy.mockImplementation((m) =>
      m === 'DELETE' ? new Promise<void>((r) => (open = r)) : undefined,
    )

    act(() => hook.result.current.remove(a))
    await waitFor(() => expect(open).toBeDefined())
    hook.rerender({ kitchenId: 'k2', start: FROM })
    open()
    await waitFor(() => expect(mockToast).toHaveBeenCalled())
    act(() => mockToast.mock.calls[0][1].action.onClick())

    await waitFor(() =>
      expect(mockSupabase.upsertSpy).toHaveBeenCalledWith(
        [expect.objectContaining({ kitchen_id: 'k1', recipe_id: a.recipe_id })],
        expect.anything(),
      ),
    )
  })

  it('a zero-row remove offers no undo and refetches the stale slot away', async () => {
    const a = slot('2026-10-12', 'dinner')
    mockSupabase.results.select = { data: [a], error: null }
    const { result } = await render()
    mockSupabase.results.delete = { data: [], error: null }
    mockSupabase.results.select = { data: [], error: null }

    act(() => result.current.remove(a))

    await waitFor(() => expect(result.current.slotsFor('2026-10-12', 'dinner')).toEqual([]))
    expect(mockToast).not.toHaveBeenCalled()
    expect(mockToast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['add', (r: ReturnType<typeof useMealPlan>) => r.add('2026-10-12', 'dinner', 'r1')],
    ['remove', (r: ReturnType<typeof useMealPlan>) => r.remove(slot('2026-10-12', 'dinner'))],
  ] as const)('a rejected %s toasts and refetches', async (_, run) => {
    const { result } = await render()
    mockSupabase.results.insert = { data: null, error: { message: 'boom' } }
    mockSupabase.results.delete = { data: null, error: { message: 'boom' } }
    const before = gets()

    act(() => run(result.current))

    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith("Couldn't update the plan. Try again."),
    )
    await waitFor(() => expect(gets()).toBe(before + 1))
  })

  it('overlapping writes refetch once, after the last one settles', async () => {
    const { result, queryClient } = await render()
    const gates: Array<() => void> = []
    mockSupabase.upsertSpy.mockImplementation(() => new Promise<void>((r) => gates.push(r)))
    const before = gets()

    act(() => {
      result.current.add('2026-10-12', 'lunch', 'r1')
      result.current.add('2026-10-13', 'dinner', 'r2')
    })
    await waitFor(() => expect(gates).toHaveLength(2))
    gates[0]()
    await waitFor(() => expect(queryClient.isMutating()).toBe(1))
    expect(gets()).toBe(before)
    gates[1]()

    await waitFor(() => expect(gets()).toBe(before + 1))
  })

  it('overlapping writes settling in the same tick still refetch once', async () => {
    const { result, queryClient } = await render()
    const gates: Array<() => void> = []
    mockSupabase.upsertSpy.mockImplementation(() => new Promise<void>((r) => gates.push(r)))
    const before = gets()

    act(() => {
      result.current.add('2026-10-12', 'lunch', 'r1')
      result.current.add('2026-10-13', 'dinner', 'r2')
    })
    await waitFor(() => expect(gates).toHaveLength(2))
    gates.forEach((open) => open())

    await waitFor(() => expect(queryClient.isMutating()).toBe(0))
    await waitFor(() => expect(gets()).toBe(before + 1))
  })

  it('a pending write holds focus refetches of its week until it settles', async () => {
    const { result, queryClient } = await render()
    let open = () => {}
    mockSupabase.upsertSpy.mockImplementation(() => new Promise<void>((r) => (open = r)))
    const before = gets()

    act(() => result.current.add('2026-10-12', 'lunch', 'r1'))
    await waitFor(() => expect(queryClient.isMutating()).toBe(1))
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['postgrest'], refetchType: 'none' })
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })
    expect(gets()).toBe(before)
    open()

    await waitFor(() => expect(gets()).toBe(before + 1))
  })

  const MON = '2026-10-12'
  const WED = '2026-10-14'
  const moved = (s: Slot, date = WED, meal_type: MealType = 'lunch') => ({
    ...s,
    date,
    meal_type,
    position: 1,
  })
  const serve =
    (...rows: Slot[]) =>
    (_: unknown, url: URL) => {
      const row = rows.find((r) => url.searchParams.get('id') === `eq.${r.id}`)
      return row
        ? { data: row, error: null }
        : { data: null, error: { code: 'PGRST116', message: '0 rows' } }
    }
  const holdPatches = () => {
    const gates: Array<() => void> = []
    mockSupabase.requestSpy.mockImplementation((m) =>
      m === 'PATCH' ? new Promise<void>((r) => gates.push(r)) : undefined,
    )
    return gates
  }
  const holdReads = () =>
    mockSupabase.requestSpy.mockImplementation((m) =>
      m === 'GET' ? new Promise<void>(() => {}) : undefined,
    )
  const moves = () => mockSupabase.rpcSpy.mock.calls.filter(([n]) => n === 'move_slot')
  // The server's answer: some row, so the move isn't taken for one of a slot already gone.
  const answer = (rows: Slot[] = [slot(MON, 'breakfast')]) =>
    (mockSupabase.results.rpc = { data: rows, error: null })
  const holdMoves = () => {
    const gates: Array<() => void> = []
    mockSupabase.requestSpy.mockImplementation((_, url) =>
      url.pathname.includes('/rpc/') ? new Promise<void>((r) => gates.push(r)) : undefined,
    )
    return gates
  }

  describe('move', () => {
    const TUE = '2026-10-13'

    it('shows the slot in the target meal before the server answers', async () => {
      const a = slot(MON, 'dinner')
      mockSupabase.results.select = { data: [a], error: null }
      const { result } = await render()
      const gates = holdMoves()

      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))

      await waitFor(() => expect(gates).toHaveLength(1))
      await waitFor(() => expect(result.current.slotsFor(WED, 'lunch')).toEqual([moved(a)]))
      expect(result.current.slotsFor(MON, 'dinner')).toEqual([])
    })

    it('calls move_slot with the slot, its new meal and index', async () => {
      const a = slot(MON, 'dinner')
      const b = slot(WED, 'lunch')
      mockSupabase.results.select = { data: [a, b], error: null }
      const { result } = await render()

      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 1 }))

      await waitFor(() =>
        expect(moves()).toEqual([
          ['move_slot', { id: a.id, date: WED, meal_type: 'lunch', index: 1 }],
        ]),
      )
    })

    it('numbers both meals it touches 1..n before the server answers', async () => {
      const x = slot(MON, 'dinner', { position: 1 })
      const a = slot(MON, 'dinner', { position: 2 })
      const y = slot(MON, 'dinner', { position: 4 })
      const b = slot(WED, 'lunch', { position: 1 })
      mockSupabase.results.select = { data: [x, a, y, b], error: null }
      const { result } = await render()
      holdMoves()

      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))

      await waitFor(() =>
        expect(result.current.slotsFor(WED, 'lunch')).toEqual([moved(a), { ...b, position: 2 }]),
      )
      expect(result.current.slotsFor(MON, 'dinner')).toEqual([x, { ...y, position: 2 }])
    })

    it('stops placing a move once its optimistic write is in, though its call is pending', async () => {
      const a = slot(MON, 'dinner')
      mockSupabase.results.select = { data: [a], error: null }
      const { result } = await render()
      const gates = holdMoves()

      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))

      expect(result.current.placing(a.id)).toBe(true)
      await waitFor(() => expect(result.current.slotsFor(WED, 'lunch')).toEqual([moved(a)]))
      await waitFor(() => expect(result.current.placing(a.id)).toBe(false))
      expect(result.current.moving(a.id)).toBe(true)
      expect(gates).toHaveLength(1)
    })

    it('ignores another move of a slot while its move is pending', async () => {
      const a = slot(MON, 'dinner')
      mockSupabase.results.select = { data: [a], error: null }
      const { result } = await render()
      answer()
      const gates = holdMoves()

      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))
      await waitFor(() => expect(gates).toHaveLength(1))
      expect(result.current.moving(a.id)).toBe(true)
      act(() => result.current.move(moved(a), { date: MON, mealType: 'breakfast', index: 0 }))
      gates.forEach((open) => open())

      await waitFor(() => expect(result.current.moving(a.id)).toBe(false))
      expect(moves()).toHaveLength(1)
      expect(result.current.slotsFor(MON, 'breakfast')).toEqual([])
    })

    it('remove names and restores the meal the card was shown in while its move is pending', async () => {
      const a = slot(MON, 'breakfast')
      mockSupabase.results.select = { data: [a], error: null }
      const { result } = await render()
      const gates = holdMoves()
      act(() => result.current.move(a, { date: MON, mealType: 'lunch', index: 0 }))
      await waitFor(() => expect(gates).toHaveLength(1))
      const shown = result.current.slotsFor(MON, 'lunch')[0]
      // The delete beats the move to the server, which still has the card in breakfast.
      mockSupabase.results.delete = { data: [a], error: null }

      act(() => result.current.remove(shown))

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith(
          `Removed "${a.recipes.name}" from Monday lunch`,
          expect.anything(),
        ),
      )
      mockSupabase.results.insert = { data: [], error: null }
      act(() => mockToast.mock.calls.at(-1)![1].action.onClick())
      await waitFor(() => expect(mockSupabase.upsertSpy).toHaveBeenCalled())
      expect(mockSupabase.upsertSpy.mock.calls[0][0]).toEqual([
        expect.objectContaining({ date: MON, meal_type: 'lunch' }),
      ])
    })

    it('remove counts its undo spot in the numbering of a move still pending', async () => {
      const a = slot('2026-10-12', 'dinner', { position: 1 })
      const b = slot('2026-10-12', 'dinner', { position: 2 })
      const c = slot('2026-10-12', 'dinner', { position: 3 })
      mockSupabase.results.select = { data: [a, b, c], error: null }
      const { result } = await render()
      const gates = holdMoves()
      act(() => result.current.move(c, { date: '2026-10-12', mealType: 'dinner', index: 0 }))
      await waitFor(() => expect(gates).toHaveLength(1))
      const cached = result.current.slotsFor('2026-10-12', 'dinner').find((s) => s.id === b.id)!
      // The server hasn't renumbered yet: the delete returns B at its old position.
      mockSupabase.results.delete = { data: [b], error: null }

      act(() => result.current.remove(cached))

      await waitFor(() => expect(mockToast).toHaveBeenCalled())
      mockSupabase.results.insert = { data: [{ ...b, id: 'back', position: 4 }], error: null }
      act(() => mockToast.mock.calls.at(-1)![1].action.onClick())
      await waitFor(() =>
        expect(result.current.slotsFor('2026-10-12', 'dinner').map((s) => s.id)).toEqual([
          c.id,
          a.id,
          'back',
        ]),
      )
    })

    it('says so when Undo meets a move of that slot still pending', async () => {
      const a = slot(MON, 'dinner')
      mockSupabase.results.select = { data: [a], error: null }
      const { result } = await render()
      answer()
      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))
      await waitFor(() => expect(mockToast).toHaveBeenCalled())
      const [, opts] = mockToast.mock.calls[0]
      const gates = holdMoves()
      act(() => result.current.move(moved(a), { date: WED, mealType: 'dinner', index: 0 }))
      await waitFor(() => expect(gates).toHaveLength(1))

      act(() => opts.action.onClick())

      expect(mockToast.error).toHaveBeenCalledWith('Recipe 1 is still moving. Try again.')
      expect(result.current.move(moved(a), { date: MON, mealType: 'dinner', index: 0 })).toBe(false)
      await new Promise((r) => setTimeout(r, 50))
      expect(gates).toHaveLength(1)
    })

    it('offers an undo that moves it back to its old index without a toast of its own', async () => {
      const x = slot(MON, 'dinner', { position: 1 })
      const a = slot(MON, 'dinner', { position: 2 })
      const y = slot(MON, 'dinner', { position: 3 })
      mockSupabase.results.select = { data: [x, a, y], error: null }
      const { result, queryClient } = await render()
      answer()
      mockSupabase.results.select = {
        data: [{ ...x, position: 1 }, { ...y, position: 2 }, moved(a)],
        error: null,
      }

      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))

      await waitFor(() => expect(mockToast).toHaveBeenCalled())
      const [message, opts] = mockToast.mock.calls[0]
      expect(message).toBe(`Moved "${a.recipes.name}" to Wednesday lunch`)
      expect(opts).toMatchObject({ id: `slot-${a.id}`, duration: 8000 })
      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      act(() => opts.action.onClick())
      await waitFor(() => expect(moves()).toHaveLength(2))
      expect(moves()[1][1]).toEqual({ id: a.id, date: MON, meal_type: 'dinner', index: 1 })
      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      expect(mockToast).toHaveBeenCalledOnce()
    })

    it('Undo from another week still moves the card back to its old index', async () => {
      const x = slot(MON, 'dinner', { position: 1 })
      const a = slot(MON, 'dinner', { position: 2 })
      mockSupabase.results.select = { data: [x, a], error: null }
      const hook = await render()
      answer()
      mockSupabase.results.select = { data: [x, moved(a, MON)], error: null }

      act(() => hook.result.current.move(a, { date: MON, mealType: 'lunch', index: 0 }))
      await waitFor(() => expect(mockToast).toHaveBeenCalled())
      await leaveWeek(hook)
      act(() => mockToast.mock.calls[0][1].action.onClick())

      await waitFor(() => expect(moves()).toHaveLength(2))
      expect(moves()[1][1]).toEqual({ id: a.id, date: MON, meal_type: 'dinner', index: 1 })
    })

    it('Undo puts the card back at its old index past a removed sibling', async () => {
      const a = slot(MON, 'dinner', { position: 2 })
      const c = slot(MON, 'dinner', { position: 3 })
      mockSupabase.results.select = { data: [a, c], error: null }
      const hook = await render()
      answer()
      mockSupabase.results.select = { data: [{ ...c, position: 1 }, moved(a, MON)], error: null }

      act(() => hook.result.current.move(a, { date: MON, mealType: 'lunch', index: 0 }))
      await waitFor(() => expect(mockToast).toHaveBeenCalled())
      act(() => mockToast.mock.calls[0][1].action.onClick())

      await waitFor(() => expect(moves()).toHaveLength(2))
      expect(moves()[1][1]).toEqual({ id: a.id, date: MON, meal_type: 'dinner', index: 0 })
    })

    it('a failed Undo from another week puts the card back in its own week', async () => {
      const x = slot(MON, 'dinner', { position: 1 })
      const a = slot(MON, 'dinner', { position: 2 })
      mockSupabase.results.select = { data: [x, a], error: null }
      const hook = await render()
      answer()
      mockSupabase.results.select = { data: [x, moved(a, MON)], error: null }
      act(() => hook.result.current.move(a, { date: MON, mealType: 'lunch', index: 0 }))
      await waitFor(() => expect(mockToast).toHaveBeenCalled())
      await waitFor(() => expect(hook.queryClient.isMutating()).toBe(0))
      await leaveWeek(hook)
      mockSupabase.results.rpc = { data: null, error: { code: 'SC003', message: 'day full' } }
      const gates = holdMoves()

      act(() => mockToast.mock.calls[0][1].action.onClick())
      await waitFor(() => expect(gates).toHaveLength(1))
      holdReads()
      hook.rerender({ kitchenId: 'k1', start: FROM })

      expect(hook.result.current.slotsFor(MON, 'dinner')).toEqual([x, a])
      expect(hook.result.current.slotsFor(MON, 'lunch')).toEqual([])
      gates[0]()
      await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
      await waitFor(() =>
        expect(hook.result.current.slotsFor(MON, 'lunch')).toEqual([moved(a, MON)]),
      )
      expect(hook.result.current.slotsFor(MON, 'dinner')).toEqual([x])
    })

    it('reorders within a meal without a toast', async () => {
      const a = slot(MON, 'dinner', { position: 1 })
      const b = slot(MON, 'dinner', { position: 2 })
      mockSupabase.results.select = { data: [a, b], error: null }
      const { result, queryClient } = await render()
      answer()

      act(() => result.current.move(a, { date: MON, mealType: 'dinner', index: 1 }))

      await waitFor(() => expect(moves()).toHaveLength(1))
      expect(moves()[0][1]).toEqual({ id: a.id, date: MON, meal_type: 'dinner', index: 1 })
      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      expect(mockToast).not.toHaveBeenCalled()
    })

    it('does nothing when the slot is already at that spot', async () => {
      const a = slot(MON, 'dinner', { position: 1 })
      const b = slot(MON, 'dinner', { position: 2 })
      mockSupabase.results.select = { data: [a, b], error: null }
      const { result } = await render()

      act(() => result.current.move(a, { date: MON, mealType: 'dinner', index: 0 }))

      expect(moves()).toEqual([])
      expect(mockToast).not.toHaveBeenCalled()
    })

    it("removing a slot dismisses its toast's undo", async () => {
      const a = slot(MON, 'dinner')
      mockSupabase.results.select = { data: [a], error: null }
      const { result } = await render()

      act(() => result.current.remove(a))

      await waitFor(() => expect(mockToast.dismiss).toHaveBeenCalledWith(`slot-${a.id}`))
    })

    it("a failed remove keeps its move's undo", async () => {
      const a = slot(MON, 'dinner')
      mockSupabase.results.select = { data: [a], error: null }
      const { result } = await render()
      mockSupabase.results.delete = { data: null, error: { code: 'XX000', message: 'boom' } }

      act(() => result.current.remove(a))

      await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
      expect(mockToast.dismiss).not.toHaveBeenCalled()
    })

    it.each([
      ['23505', 'That recipe is already in that meal. Recipe 1 is back in Monday dinner.'],
      ['SC003', 'This day is full. Recipe 1 is back in Monday dinner.'],
      ['XX000', "Couldn't move Recipe 1. It's back in Monday dinner."],
    ])('a move rejected with %s toasts %j and puts both meals back', async (code, message) => {
      const a = slot(MON, 'dinner', { position: 1 })
      const x = slot(MON, 'dinner', { position: 2 })
      const b = slot(WED, 'lunch', { position: 1 })
      mockSupabase.results.select = { data: [a, x, b], error: null }
      const { result } = await render()
      mockSupabase.results.rpc = { data: null, error: { code, message: 'rejected' } }
      holdReads()

      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))

      await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith(message))
      await waitFor(() => expect(result.current.slotsFor(MON, 'dinner')).toEqual([a, x]))
      expect(result.current.slotsFor(WED, 'lunch')).toEqual([b])
      expect(mockToast).not.toHaveBeenCalled()
    })

    it('a move rejected with 23505 toasts without reporting the error', async () => {
      const a = slot(MON, 'dinner')
      mockSupabase.results.select = { data: [a], error: null }
      const { result } = await render()
      mockSupabase.results.rpc = { data: null, error: { code: '23505', message: 'dup' } }
      holdReads()
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))

      await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it('a move of a slot already gone toasts nothing and refetches it away', async () => {
      const a = slot(MON, 'dinner')
      mockSupabase.results.select = { data: [a], error: null }
      const { result, queryClient } = await render()
      answer([])
      mockSupabase.results.select = { data: [], error: null }

      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))

      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      await waitFor(() => expect(result.current.slotsFor(WED, 'lunch')).toEqual([]))
      expect(result.current.slotsFor(MON, 'dinner')).toEqual([])
      expect(mockToast.error).not.toHaveBeenCalled()
      expect(mockToast).not.toHaveBeenCalled()
    })

    it('a rejected move leaves a concurrent move of another slot in place', async () => {
      const a = slot(MON, 'dinner')
      const b = slot(TUE, 'dinner')
      mockSupabase.results.select = { data: [a, b], error: null }
      const { result } = await render()
      mockSupabase.results.rpc = ({ id }: { id: string }) =>
        id === a.id
          ? { data: null, error: { code: 'SC003', message: 'day full' } }
          : { data: [moved(b)], error: null }
      const gates = holdMoves()

      act(() => {
        result.current.move(a, { date: MON, mealType: 'lunch', index: 0 })
        result.current.move(b, { date: WED, mealType: 'lunch', index: 0 })
      })
      await waitFor(() => expect(gates).toHaveLength(1))
      holdReads()
      gates[0]()

      await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
      await waitFor(() => expect(result.current.slotsFor(MON, 'dinner')).toEqual([a]))
      expect(result.current.slotsFor(WED, 'lunch')).toEqual([moved(b)])
    })

    it('a rejected move leaves a sibling it renumbered where a later move put it', async () => {
      const a = slot(MON, 'dinner', { position: 1 })
      const b = slot(MON, 'dinner', { position: 2 })
      const c = slot(MON, 'dinner', { position: 3 })
      mockSupabase.results.select = { data: [a, b, c], error: null }
      const { result } = await render()
      mockSupabase.results.rpc = ({ id }: { id: string }) =>
        id === a.id
          ? { data: null, error: { code: 'SC003', message: 'day full' } }
          : { data: [moved(b)], error: null }
      const gates = holdMoves()

      act(() => result.current.move(a, { date: MON, mealType: 'dinner', index: 2 }))
      await waitFor(() => expect(gates).toHaveLength(1))
      act(() =>
        result.current.move({ ...b, position: 1 }, { date: WED, mealType: 'lunch', index: 0 }),
      )
      holdReads()
      gates[0]()

      await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
      await waitFor(() => expect(result.current.slotsFor(MON, 'dinner')).toContainEqual(a))
      expect(result.current.slotsFor(MON, 'dinner').map((s) => s.id)).not.toContain(b.id)
      expect(result.current.slotsFor(WED, 'lunch')).toEqual([moved(b)])
    })

    it('sends a move only once the one before it has settled', async () => {
      const a = slot(MON, 'dinner', { position: 1 })
      const b = slot(MON, 'dinner', { position: 2 })
      const c = slot(MON, 'dinner', { position: 3 })
      mockSupabase.results.select = { data: [a, b, c], error: null }
      const { result } = await render()
      answer()
      const gates = holdMoves()

      act(() => result.current.move(c, { date: MON, mealType: 'dinner', index: 0 }))
      await waitFor(() => expect(result.current.slotsFor(MON, 'dinner')[0].id).toBe(c.id))
      act(() =>
        result.current.move({ ...b, position: 3 }, { date: MON, mealType: 'dinner', index: 1 }),
      )

      await waitFor(() =>
        expect(result.current.slotsFor(MON, 'dinner').map((s) => s.id)).toEqual([c.id, b.id, a.id]),
      )
      await waitFor(() => expect(gates).toHaveLength(1))
      await new Promise((r) => setTimeout(r, 20))
      expect(gates).toHaveLength(1)
      gates[0]()
      await waitFor(() => expect(gates).toHaveLength(2))
    })

    it('overlapping moves refetch once, after the last one settles', async () => {
      const a = slot(MON, 'dinner')
      const b = slot(MON, 'dinner')
      mockSupabase.results.select = { data: [a, b], error: null }
      const { result, queryClient } = await render()
      answer()
      const gates = holdMoves()
      const before = gets()

      act(() => {
        result.current.move(a, { date: WED, mealType: 'lunch', index: 0 })
        result.current.move(b, { date: WED, mealType: 'breakfast', index: 0 })
      })
      await waitFor(() => expect(gates).toHaveLength(1))
      gates[0]()
      await waitFor(() => expect(gates).toHaveLength(2))
      expect(queryClient.isMutating()).toBe(1)
      expect(gets()).toBe(before)
      gates[1]()

      await waitFor(() => expect(gets()).toBe(before + 1))
      await act(() => new Promise((r) => setTimeout(r, 20)))
      expect(gets()).toBe(before + 1)
    })
  })

  describe('swap', () => {
    const hit = { id: 'rn', slug: 'new', name: 'New' }
    const swapped = (s: Slot): Slot => ({
      ...s,
      recipe_id: hit.id,
      recipes: hit,
    })
    const setup = async (others = 0) => {
      const a = slot(MON, 'dinner')
      const rest = Array.from({ length: others }, () => slot(MON, 'dinner'))
      mockSupabase.results.select = { data: [a, ...rest], error: null }
      return { a, rest, ...(await render()) }
    }

    it('shows the new recipe in place before the PATCH resolves', async () => {
      const {
        a,
        rest: [b],
        result,
      } = await setup(1)
      mockSupabase.results.update = serve(swapped(a))
      const gates = holdPatches()

      act(() => result.current.swap(a, hit))

      await waitFor(() => expect(gates).toHaveLength(1))
      await waitFor(() => expect(result.current.slotsFor(MON, 'dinner')).toEqual([swapped(a), b]))
    })

    it('PATCHes only the recipe', async () => {
      const { a, result } = await setup()
      const update = vi.fn(serve(swapped(a)))
      mockSupabase.results.update = update

      act(() => result.current.swap(a, hit))

      await waitFor(() => expect(update).toHaveBeenCalledOnce())
      expect(update.mock.calls[0][0]).toEqual({ recipe_id: hit.id })
      expect(update.mock.calls[0][1].searchParams.get('id')).toBe(`eq.${a.id}`)
    })

    it('offers an undo that restores the recipe without a toast of its own', async () => {
      const { a, result, queryClient } = await setup()
      const update = vi.fn(serve(swapped(a)))
      mockSupabase.results.update = update
      mockSupabase.results.select = { data: [swapped(a)], error: null }

      act(() => result.current.swap(a, hit))

      await waitFor(() => expect(mockToast).toHaveBeenCalled())
      const [message, opts] = mockToast.mock.calls[0]
      expect(message).toBe('Swapped "Recipe 1" for "New" in Monday dinner')
      expect(opts).toMatchObject({ id: `slot-${a.id}`, duration: 8000 })
      update.mockImplementation(serve(a))
      mockSupabase.results.select = { data: [a], error: null }
      act(() => opts.action.onClick())
      await waitFor(() => expect(result.current.slotsFor(MON, 'dinner')).toEqual([a]))
      expect(update.mock.calls[1][0]).toEqual({ recipe_id: a.recipe_id })
      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      expect(mockToast).toHaveBeenCalledOnce()
    })

    it("a swap after a move replaces the move's toast", async () => {
      const { a, result, queryClient } = await setup()
      const there = moved(a, WED, 'dinner')
      answer([there])
      act(() => result.current.move(a, { date: WED, mealType: 'dinner', index: 0 }))
      await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1))
      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      mockSupabase.results.update = serve(swapped(there))

      act(() => result.current.swap(there, hit))

      await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(2))
      expect(mockToast.mock.calls.map(([, o]) => o.id)).toEqual([`slot-${a.id}`, `slot-${a.id}`])
    })

    it.each([
      ['23505', 'That recipe is already in that meal. Recipe 1 is back in Monday dinner.'],
      ['23514', "Couldn't swap Recipe 1. It's back in Monday dinner."],
    ])('a swap rejected with %s toasts %j and puts the recipe back', async (code, message) => {
      const {
        a,
        rest: [b],
        result,
      } = await setup(1)
      mockSupabase.results.update = { data: null, error: { code, message: 'rejected' } }
      holdReads()
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

      act(() => result.current.swap(a, hit))

      await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith(message))
      await waitFor(() => expect(result.current.slotsFor(MON, 'dinner')).toEqual([a, b]))
      expect(mockToast).not.toHaveBeenCalled()
      if (code === '23505') expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it('a zero-row swap toasts nothing', async () => {
      const { a, result, queryClient } = await setup()
      mockSupabase.results.update = serve()
      mockSupabase.results.select = { data: [], error: null }
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

      act(() => result.current.swap(a, hit))

      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      expect(mockToast.error).not.toHaveBeenCalled()
      expect(mockToast).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it('a forward 23503 toasts the generic copy and is reported', async () => {
      const { a, result } = await setup()
      mockSupabase.results.update = { data: null, error: { code: '23503', message: 'fk' } }
      holdReads()
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

      act(() => result.current.swap(a, hit))

      await waitFor(() =>
        expect(mockToast.error).toHaveBeenCalledWith(
          "Couldn't swap Recipe 1. It's back in Monday dinner.",
        ),
      )
      expect(spy).toHaveBeenCalled()
      spy.mockRestore()
    })

    it('an Undo 23503 toasts the deleted-recipe copy without reporting', async () => {
      const { a, result, queryClient } = await setup()
      mockSupabase.results.update = serve(swapped(a))
      mockSupabase.results.select = { data: [swapped(a)], error: null }
      act(() => result.current.swap(a, hit))
      await waitFor(() => expect(mockToast).toHaveBeenCalled())
      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      const [, opts] = mockToast.mock.calls[0]
      mockSupabase.results.update = { data: null, error: { code: '23503', message: 'fk' } }
      holdReads()
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

      act(() => opts.action.onClick())

      await waitFor(() =>
        expect(mockToast.error).toHaveBeenCalledWith(
          '"Recipe 1" no longer exists, so it can\'t be restored. New stays in Monday dinner.',
        ),
      )
      await waitFor(() => expect(result.current.slotsFor(MON, 'dinner')).toEqual([swapped(a)]))
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it("refuses a swap while the slot's move is pending", async () => {
      const { a, result } = await setup()
      const update = vi.fn(serve(a))
      mockSupabase.results.update = update
      answer()
      const gates = holdMoves()
      act(() => result.current.move(a, { date: WED, mealType: 'lunch', index: 0 }))
      await waitFor(() => expect(gates).toHaveLength(1))

      act(() => result.current.swap(a, hit))

      expect(mockToast.error).toHaveBeenCalledWith('Recipe 1 is still moving. Try again.')
      gates.forEach((open) => open())
      await waitFor(() => expect(result.current.moving(a.id)).toBe(false))
      expect(update).not.toHaveBeenCalled()
    })
  })
})
