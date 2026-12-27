import 'client-only'

import { useCallback, useMemo, useState } from 'react'
import {
  encode,
  useDeleteItem,
  useInsertMutation,
  useQuery,
  useUpdateMutation,
  useUpsertItem,
} from '@supabase-cache-helpers/postgrest-react-query'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { isSyncing } from '@/lib/supabase/query-client'
import { KITCHEN_LIMIT, codeOf } from '@/lib/data/db-errors'
import { queryStatus } from '@/lib/data/query-status'
import { kitchenLabel } from '@/lib/kitchens/kitchen-label'
import { liveKitchens } from '@/lib/kitchens/current-kitchen'
import {
  COLUMNS,
  allKitchensQuery,
  purgeKitchen,
  restoreKitchen,
  softDeleteKitchen,
} from '@/lib/kitchens/queries'
import type { Kitchen } from '@/lib/kitchens/types'

// id tiebreak gives the trash a total order.
const byDeletedAtDesc = (a: Kitchen, b: Kitchen) =>
  (b.deleted_at ?? '').localeCompare(a.deleted_at ?? '') || a.id.localeCompare(b.id)

export function useKitchens() {
  const [supabase] = useState(createClient)
  const queryClient = useQueryClient()

  const kitchensQuery = useMemo(() => allKitchensQuery(supabase), [supabase])

  const query = useQuery(kitchensQuery, { staleTime: Infinity })
  const queryKey = useMemo(() => encode(kitchensQuery, false), [kitchensQuery])

  const rows = useMemo(() => (query.data ?? []) as Kitchen[], [query.data])

  const upsertItem = useUpsertItem<Kitchen>({
    table: 'kitchens',
    schema: 'public',
    primaryKeys: ['id'],
  })
  const deleteItem = useDeleteItem<Kitchen>({
    table: 'kitchens',
    schema: 'public',
    primaryKeys: ['id'],
  })

  const kitchens = useMemo(() => liveKitchens(rows), [rows])
  const deleted = useMemo(() => rows.filter((k) => k.deleted_at).sort(byDeletedAtDesc), [rows])

  const status = queryStatus(query)

  const retry = () => void query.refetch()

  // Invalidation forces a refetch even under staleTime: Infinity, reconciling the list to server truth.
  // Skipped while a write is pending: the refetch after the last one settles covers it.
  const refresh = useCallback(async () => {
    if (!isSyncing(queryClient, 'kitchens')) await queryClient.invalidateQueries({ queryKey })
  }, [queryClient, queryKey])

  const insert = useInsertMutation(supabase.from('kitchens'), ['id'], COLUMNS, {
    meta: { syncs: 'kitchens', handled: [KITCHEN_LIMIT] },
  })
  const update = useUpdateMutation(supabase.from('kitchens'), ['id'], COLUMNS, {
    meta: { syncs: 'kitchens' },
  })

  const create = async (name: string) => {
    try {
      await insert.mutateAsync([{ name }])
      return true
    } catch (e) {
      toast.error(
        codeOf(e) === KITCHEN_LIMIT
          ? "You've reached the kitchen limit. Delete a kitchen and empty it from the trash to make room."
          : "Couldn't create the kitchen. Try again.",
      )
      return false
    }
  }

  const rename = async (id: string, name: string) => {
    if (name === rows.find((k) => k.id === id)?.name) return true
    try {
      // useUpdateMutation's fetcher is .single(), so a 0-row match (RLS-filtered / stale id) rejects.
      await update.mutateAsync({ id, name })
      return true
    } catch {
      toast.error("Couldn't rename the kitchen. Try again.")
      return false
    }
  }

  const restoreMutation = useMutation({
    meta: { syncs: 'kitchens' },
    mutationFn: (kitchen: Kitchen) => restoreKitchen(supabase, kitchen.id),
    onMutate: async (kitchen: Kitchen) => {
      await upsertItem({ ...kitchen, deleted_at: null })
    },
    onError: async (_e, kitchen) => {
      await upsertItem(kitchen)
      toast.error(`Couldn't restore "${kitchenLabel(kitchen.name)}". Try again.`)
    },
  })
  const restore = (kitchen: Kitchen) => restoreMutation.mutate(kitchen)

  const softDeleteMutation = useMutation({
    meta: { syncs: 'kitchens' },
    mutationFn: (kitchen: Kitchen) => softDeleteKitchen(supabase, kitchen.id),
    onMutate: async (kitchen: Kitchen) => {
      // Client stamp so an open trash list shows it as just deleted without waiting for the settle refetch,
      // which replaces it with the DB's authoritative deleted_at. Carried to onSuccess so the undo
      // toast restores a row that still reads as trashed if the undo itself fails.
      const trashed = { ...kitchen, deleted_at: new Date().toISOString() }
      await upsertItem(trashed)
      return { trashed }
    },
    onSuccess: (_data, kitchen, ctx) =>
      // Stable per-kitchen id so a double-tap collapses to one toast (both idempotent RPCs still run),
      // while deletes of different kitchens keep distinct ids and stack, each naming its own kitchen.
      toast(`"${kitchenLabel(kitchen.name)}" moved to trash`, {
        id: `trash-${kitchen.id}`,
        duration: 8000,
        action: { label: 'Undo', onClick: () => restore(ctx.trashed) },
      }),
    onError: async (_e, kitchen) => {
      await upsertItem(kitchen)
      toast.error(`Couldn't delete "${kitchenLabel(kitchen.name)}". Try again.`)
    },
  })
  const softDelete = (kitchen: Kitchen) => softDeleteMutation.mutate(kitchen)

  const purgeMutation = useMutation({
    meta: { syncs: 'kitchens' },
    mutationFn: (kitchen: Kitchen) => purgeKitchen(supabase, kitchen.id),
    onMutate: async (kitchen: Kitchen) => {
      await deleteItem(kitchen)
    },
    onError: async (_e, kitchen) => {
      await upsertItem(kitchen)
      toast.error(`Couldn't permanently delete "${kitchenLabel(kitchen.name)}". Try again.`)
    },
  })
  const purge = (kitchen: Kitchen) => purgeMutation.mutate(kitchen)

  return {
    kitchens,
    status,
    retry,
    create,
    rename,
    softDelete,
    deleted,
    refresh,
    restore,
    purge,
  }
}
