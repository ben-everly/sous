'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  prefetchQuery,
  useDeleteMutation,
  useQuery,
  useUpsertItem,
  useUpsertMutation,
} from '@supabase-cache-helpers/postgrest-react-query'
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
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
import { SLOT_COLUMNS, mealPlanQuery, type Slot } from '@/lib/plan/queries'
import { MAX_SLOTS_PER_DAY, mealLabel, shiftWeek, type MealType } from '@/lib/plan/week'

const FRESH = Infinity
const CHANGE = ['change-slot']
const CHANGEABLE = ['date', 'meal_type', 'recipe_id'] as const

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
    onSuccess: (slot: Slot | null, { id }) => {
      // Its move's or swap's Undo would otherwise bring the slot back until the settle refetch.
      toast.dismiss(`slot-${id}`)
      // A 0-row delete (already gone, or its kitchen trashed) resolves null: nothing to undo.
      if (slot)
        toast(`Removed "${slot.recipes.name}" from ${mealLabel(slot.date, slot.meal_type)}`, {
          id: `remove-${slot.id}`,
          duration: 8000,
          action: {
            label: 'Undo',
            onClick: () =>
              upsert.mutate([
                {
                  kitchen_id: slot.kitchen_id,
                  date: slot.date,
                  meal_type: slot.meal_type,
                  recipe_id: slot.recipe_id,
                },
              ]),
          },
        })
    },
  })

  // Not useUpdateMutation: it writes the cache only once the server answers, so a dropped card
  // would snap back, then jump; and its variables are the PATCH body, which can't carry the rows
  // sync matches reads against.
  const upsertItem = useUpsertItem<Slot>({
    primaryKeys: ['id'],
    table: 'meal_plan_slots',
    schema: 'public',
  })
  // Both rows, so sync covers the reads the card leaves and the ones it lands in.
  type Change = [from: Slot, to: Slot]
  const swapped = (from: Slot, to: Slot) => from.recipe_id !== to.recipe_id
  const write = {
    mutationKey: CHANGE,
    meta: {
      syncs: 'meal_plan_slots' as const,
      handled: [NO_ROW, DAY_LIMIT, UNIQUE_VIOLATION] as const,
    },
    mutationFn: async ([from, to]: Change) => {
      // Only the changed columns: resending the rest from this cache could revert another
      // client's move or swap of the same slot.
      const patch = Object.fromEntries(
        CHANGEABLE.filter((k) => from[k] !== to[k]).map((k) => [k, to[k]]),
      ) as Partial<Pick<Slot, (typeof CHANGEABLE)[number]>>
      const { error } = await supabase
        .from('meal_plan_slots')
        .update(patch)
        .eq('id', to.id)
        .select('id')
        .single()
      if (error) throw error
    },
    onMutate: ([, to]: Change) => upsertItem(to),
    onError: async (e: unknown, [from, to]: Change) => {
      // A 0-row change (removed, or its kitchen trashed) is a no-op: the settle refetch drops the row.
      if (codeOf(e) === NO_ROW) return
      await upsertItem(from)
      const [name, meal, why] = [from.recipes.name, mealLabel(from.date, from.meal_type), reason(e)]
      const verb = swapped(from, to) ? 'swap' : 'move'
      toast.error(
        why
          ? `${why} ${name} is back in ${meal}.`
          : `Couldn't ${verb} ${name}. It's back in ${meal}.`,
      )
    },
  }
  const undo = useMutation({
    ...write,
    meta: { ...write.meta, handled: [...write.meta.handled, FK_VIOLATION] },
    onError: async (e: unknown, [from, to]: Change) => {
      if (codeOf(e) !== FK_VIOLATION) return write.onError(e, [from, to])
      await upsertItem(from)
      toast.error(
        `"${to.recipes.name}" no longer exists, so it can't be restored. ${from.recipes.name} stays in ${mealLabel(from.date, from.meal_type)}.`,
      )
    },
  })
  const edit = useMutation({
    ...write,
    onSuccess: (_data: void, [from, to]: Change) =>
      void toast(
        swapped(from, to)
          ? `Swapped "${from.recipes.name}" for "${to.recipes.name}" in ${mealLabel(to.date, to.meal_type)}`
          : `Moved "${to.recipes.name}" to ${mealLabel(to.date, to.meal_type)}`,
        {
          id: `slot-${to.id}`,
          duration: 8000,
          action: { label: 'Undo', onClick: () => change(undo, to, from) },
        },
      ),
  })
  const moving = (id: string) =>
    queryClient.isMutating({
      mutationKey: CHANGE,
      predicate: (m) => (m.state.variables as Change)[0].id === id,
    }) > 0
  const change = (m: typeof edit, from: Slot, to: Slot) => {
    // One change per slot at a time: a failed one's rollback would land over the later one.
    if (moving(from.id)) return void toast.error(`${from.recipes.name} is still moving. Try again.`)
    m.mutate([from, to])
  }
  // Re-renders when a change settles; `moving` reads the cache itself, since mutate() marks the
  // change pending before this count catches up.
  useIsMutating({ mutationKey: CHANGE })

  return {
    status: queryStatus(query),
    week: query.isPlaceholderData ? shown.week : start,
    stale: query.isPlaceholderData,
    retry: () => void query.refetch(),
    slotsFor: (date: string, mealType: MealType) =>
      (query.data ?? []).filter((s) => s.date === date && s.meal_type === mealType),
    dayFull: (date: string) =>
      (query.data ?? []).filter((s) => s.date === date).length >= MAX_SLOTS_PER_DAY,
    add,
    remove: (slot: Slot) => del.mutate(slot),
    move: (slot: Slot, date: string, mealType: MealType) =>
      change(edit, slot, { ...slot, date, meal_type: mealType }),
    swap: (slot: Slot, recipe: RecipeHit) =>
      change(edit, slot, {
        ...slot,
        recipe_id: recipe.id,
        recipes: { id: recipe.id, slug: recipe.slug, name: recipe.name },
      }),
    moving,
  }
}
