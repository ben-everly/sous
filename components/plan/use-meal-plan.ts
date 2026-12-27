import 'client-only'

import { useEffect, useMemo, useState } from 'react'
import { parseISO } from 'date-fns'
import {
  encode,
  prefetchQuery,
  useDeleteMutation,
  useQuery,
  useUpsertItem,
  useUpsertMutation,
} from '@supabase-cache-helpers/postgrest-react-query'
import { useIsMutating, useMutation, useMutationState, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import {
  DAY_LIMIT,
  FK_VIOLATION,
  codeOf,
  NO_ROW,
  SLOT_LIMIT,
  UNIQUE_VIOLATION,
} from '@/lib/data/db-errors'
import { queryStatus } from '@/lib/data/query-status'
import type { RecipeHit } from '@/lib/recipes/queries'
import { SLOT_COLUMNS, mealPlanQuery, moveSlot, type Slot } from '@/lib/plan/queries'
import { atIndex, mealSlots, movedRows, type Place } from '@/lib/plan/move'
import { MAX_SLOTS_PER_DAY, mealLabel, shiftWeek, weekOf, type MealType } from '@/lib/plan/week'

const FRESH = Infinity
const CHANGE = ['change-slot']
// Under CHANGE, a prefix that matches both a slot's moves and its swaps.
const MOVE = [...CHANGE, 'move']

export function useMealPlan(kitchenId: string, start: string) {
  const [supabase] = useState(createClient)
  const queryClient = useQueryClient()

  const builder = useMemo(
    () => mealPlanQuery(supabase, kitchenId, start),
    [supabase, kitchenId, start],
  )
  const [shown, setShown] = useState({ kitchenId, week: start })
  const query = useQuery(builder, {
    staleTime: FRESH,
    placeholderData: (prev) => (shown.kitchenId === kitchenId ? prev : undefined),
  })
  const landed = query.data !== undefined && !query.isPlaceholderData
  const behind = shown.kitchenId !== kitchenId || shown.week !== start
  if (landed && behind) setShown({ kitchenId, week: start })
  useEffect(() => {
    ;[-1, 1].forEach((n) => {
      const s = shiftWeek(start, n)
      if (s)
        void prefetchQuery(queryClient, mealPlanQuery(supabase, kitchenId, s), {
          staleTime: FRESH,
        })
    })
  }, [supabase, queryClient, kitchenId, start])

  const reason = (e: unknown) =>
    codeOf(e) === SLOT_LIMIT
      ? "This kitchen's meal plan is full."
      : codeOf(e) === DAY_LIMIT
        ? 'This day is full.'
        : codeOf(e) === UNIQUE_VIOLATION
          ? 'That recipe is already in that meal.'
          : null
  const onError = (e: unknown) =>
    void toast.error(reason(e) ?? "Couldn't update the plan. Try again.")
  const upsert = useUpsertMutation(supabase.from('meal_plan_slots'), ['id'], SLOT_COLUMNS, {
    onConflict: 'kitchen_id,date,meal_type,recipe_id',
    ignoreDuplicates: true,
    meta: { syncs: 'meal_plan_slots', handled: [SLOT_LIMIT, DAY_LIMIT] },
    onError,
  })
  const add = (date: string, mealType: MealType, recipeId: string) =>
    upsert.mutate([{ kitchen_id: kitchenId, date, meal_type: mealType, recipe_id: recipeId }])

  const del = useDeleteMutation(supabase.from('meal_plan_slots'), ['id'], SLOT_COLUMNS, {
    meta: { syncs: 'meal_plan_slots' },
    onError,
    onSuccess: (slot: Slot | null, removed) => {
      // Its move's or swap's Undo would otherwise bring the slot back until the settle refetch.
      toast.dismiss(`slot-${removed.id}`)
      // A 0-row delete (already gone, or its kitchen trashed) resolves null: nothing to undo.
      if (!slot) return
      // As the user saw it: the server's row can predate a move still pending.
      const was = { ...slot, ...removed }
      const index = before(was)
      toast(`Removed "${was.recipes.name}" from ${mealLabel(was.date, was.meal_type)}`, {
        id: `remove-${was.id}`,
        duration: 8000,
        action: {
          label: 'Undo',
          // Added at the end, then moved back to its old index in the meal as it stands now. Chained
          // on the promise: a per-call onSuccess is dropped once the shared observer mutates again.
          // The hook's onError already toasts a failure.
          onClick: () =>
            void upsert
              .mutateAsync([
                {
                  kitchen_id: was.kitchen_id,
                  date: was.date,
                  meal_type: was.meal_type,
                  recipe_id: was.recipe_id,
                },
              ])
              .then(
                (rows) => {
                  const back = rows?.[0]
                  if (back) shift(undo, back, { date: back.date, mealType: back.meal_type, index })
                },
                () => {},
              ),
        },
      })
    },
  })

  const upsertItem = useUpsertItem<Slot>({
    primaryKeys: ['id'],
    table: 'meal_plan_slots',
    schema: 'public',
  })
  type Meal = Pick<Slot, 'date' | 'meal_type'>
  const inMeal = (a: Meal, b: Meal) => a.date === b.date && a.meal_type === b.meal_type
  // The cached rows of the slot's own week: an Undo can run after the planner has left it.
  const weekRows = (slot: Pick<Slot, 'kitchen_id' | 'date'>) => {
    const week = weekOf(parseISO(slot.date), start)
    const key = week && encode(mealPlanQuery(supabase, slot.kitchen_id, week), false)
    return (key && queryClient.getQueryData<{ data: Slot[] }>(key)?.data) || []
  }
  // The slot's index in its meal, counted in the cache's numbering.
  const before = (slot: Slot) =>
    mealSlots(weekRows(slot), { date: slot.date, mealType: slot.meal_type }, slot.id).filter(
      (s) => s.position < slot.position,
    ).length
  // Both rows, so sync covers the reads the card leaves and the ones it lands in. `to` is the slot
  // in its new meal at position index + 1.
  type Move = [from: Slot, to: Slot]
  type Moved = { was: Slot; index: number; undone: [wrote: Slot, old: Slot][] }
  const write = {
    mutationKey: MOVE,
    // One at a time, in order: each sends an index counted with the moves before it already made,
    // and the server ranks it against the meal as it stands when the call runs.
    scope: { id: 'move_slot' },
    meta: {
      syncs: 'meal_plan_slots' as const,
      handled: [DAY_LIMIT, UNIQUE_VIOLATION] as const,
    },
    // A move of a slot already gone (removed, or its kitchen trashed) returns no rows: the settle
    // refetch drops it.
    mutationFn: ([, to]: Move) =>
      moveSlot(supabase, {
        id: to.id,
        date: to.date,
        meal_type: to.meal_type,
        index: to.position - 1,
      }),
    onMutate: async ([from, to]: Move) => {
      const week = weekRows(to)
      const was = week.find((s) => s.id === from.id) ?? from
      const writes = movedRows(week, to)
      const undone = writes.flatMap((w) => {
        const old = week.find((s) => s.id === w.id)
        return old ? [[w, old] as [Slot, Slot]] : []
      })
      // Before the writes renumber the meal it leaves: `was.position` is in the old numbering.
      const index = before(was)
      await Promise.all(writes.map((w) => upsertItem(w)))
      return { was, index, undone } satisfies Moved
    },
    onError: async (e: unknown, _: Move, context?: Moved) => {
      if (!context) return
      const { was, undone } = context
      // Skips a sibling a later move has since renumbered, so that move's optimistic state
      // survives; the settle refetch fixes the positions.
      const now = weekRows(was)
      await Promise.all(
        undone
          .filter(([w]) => {
            const s = now.find((r) => r.id === w.id)
            return w.id === was.id || (s && inMeal(s, w) && s.position === w.position)
          })
          .map(([, old]) => upsertItem(old)),
      )
      const [name, meal, why] = [was.recipes.name, mealLabel(was.date, was.meal_type), reason(e)]
      // Says where the card went, since the drop announcement already placed it in the target.
      toast.error(
        why ? `${why} ${name} is back in ${meal}.` : `Couldn't move ${name}. It's back in ${meal}.`,
      )
    },
  }
  const undo = useMutation(write)
  const move = useMutation({
    ...write,
    onSuccess: (rows: unknown[], [, to]: Move, { was, index }: Moved) => {
      // A reorder within a meal is visible on the card itself.
      if (!rows.length || inMeal(was, to)) return
      toast(`Moved "${to.recipes.name}" to ${mealLabel(to.date, to.meal_type)}`, {
        id: `slot-${to.id}`,
        duration: 8000,
        action: {
          label: 'Undo',
          onClick: () => void shift(undo, to, { date: was.date, mealType: was.meal_type, index }),
        },
      })
    },
  })
  // Not useUpdateMutation: it writes the cache only once the server answers, so a swapped card
  // would show its old recipe until then; and its variables are the PATCH body, which can't carry
  // the rows sync matches reads against.
  type Swap = [from: Slot, to: Slot]
  const swapWrite = {
    mutationKey: CHANGE,
    meta: {
      syncs: 'meal_plan_slots' as const,
      handled: [NO_ROW, UNIQUE_VIOLATION] as const,
    },
    mutationFn: async ([, to]: Swap) => {
      const { error } = await supabase
        .from('meal_plan_slots')
        .update({ recipe_id: to.recipe_id })
        .eq('id', to.id)
        .select('id')
        .single()
      if (error) throw error
    },
    onMutate: ([, to]: Swap) => upsertItem(to),
    onError: async (e: unknown, [from]: Swap) => {
      // A 0-row swap (removed, or its kitchen trashed) is a no-op: the settle refetch drops the row.
      if (codeOf(e) === NO_ROW) return
      await upsertItem(from)
      const [name, meal, why] = [from.recipes.name, mealLabel(from.date, from.meal_type), reason(e)]
      toast.error(
        why ? `${why} ${name} is back in ${meal}.` : `Couldn't swap ${name}. It's back in ${meal}.`,
      )
    },
  }
  const unswap = useMutation({
    ...swapWrite,
    meta: { ...swapWrite.meta, handled: [...swapWrite.meta.handled, FK_VIOLATION] },
    onError: async (e: unknown, [from, to]: Swap) => {
      if (codeOf(e) !== FK_VIOLATION) return swapWrite.onError(e, [from, to])
      await upsertItem(from)
      toast.error(
        `"${to.recipes.name}" no longer exists, so it can't be restored. ${from.recipes.name} stays in ${mealLabel(from.date, from.meal_type)}.`,
      )
    },
  })
  const swap = useMutation({
    ...swapWrite,
    onSuccess: (_data: void, [from, to]: Swap) =>
      void toast(
        `Swapped "${from.recipes.name}" for "${to.recipes.name}" in ${mealLabel(to.date, to.meal_type)}`,
        {
          id: `slot-${to.id}`,
          duration: 8000,
          action: { label: 'Undo', onClick: () => change(unswap, to, from) },
        },
      ),
  })
  const moving = (id: string) =>
    queryClient.isMutating({
      mutationKey: CHANGE,
      predicate: (m) => (m.state.variables as Move)[0].id === id,
    }) > 0
  // Places a slot at an index of a meal; the server ranks it against the meal as it stands then.
  // Whether the move started.
  const shift = (m: typeof move, slot: Slot, place: Place) => {
    // One move per slot at a time: a failed one's rollback would land over the later one.
    if (moving(slot.id)) {
      toast.error(`${slot.recipes.name} is still moving. Try again.`)
      return false
    }
    if (atIndex(weekRows(slot), slot, place)) return false
    const { date, mealType, index } = place
    m.mutate([slot, { ...slot, date, meal_type: mealType, position: index + 1 }])
    return true
  }
  const change = (m: typeof swap, from: Slot, to: Slot) => {
    if (moving(from.id)) return void toast.error(`${from.recipes.name} is still moving. Try again.`)
    m.mutate([from, to])
  }
  // Re-renders when a move or swap settles; `moving` reads the cache itself, since mutate() marks
  // it pending before this count catches up.
  useIsMutating({ mutationKey: CHANGE })
  // Moves whose optimistic write isn't in the cache yet: onMutate's result is their context.
  const placing = useMutationState({
    filters: { mutationKey: MOVE, status: 'pending' },
    select: (m) => (m.state.context === undefined ? (m.state.variables as Move)[0].id : null),
  })

  return {
    status: queryStatus(query),
    week: query.isPlaceholderData ? shown.week : start,
    stale: query.isPlaceholderData,
    retry: () => void query.refetch(),
    slotsFor: (date: string, mealType: MealType) => mealSlots(query.data ?? [], { date, mealType }),
    dayFull: (date: string) =>
      (query.data ?? []).filter((s) => s.date === date).length >= MAX_SLOTS_PER_DAY,
    add,
    remove: (slot: Slot) => del.mutate(slot),
    move: (slot: Slot, to: Place) => shift(move, slot, to),
    swap: (slot: Slot, recipe: RecipeHit) =>
      change(swap, slot, {
        ...slot,
        recipe_id: recipe.id,
        recipes: { id: recipe.id, slug: recipe.slug, name: recipe.name },
      }),
    moving,
    placing: (id: string) => placing.includes(id),
  }
}
