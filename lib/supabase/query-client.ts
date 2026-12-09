import { PostgrestFilter } from '@supabase-cache-helpers/postgrest-core'
import { decode } from '@supabase-cache-helpers/postgrest-react-query'
import {
  MutationCache,
  QueryCache,
  QueryClient,
  type Mutation,
  type Query,
} from '@tanstack/react-query'
import type { DbErrorCode } from '@/lib/data/db-errors'
import { reportClientError } from '@/lib/data/report-client-error'
import type { Database } from '@/types/database.types'

type Table = keyof Database['public']['Tables']

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { syncs?: Table; handled?: readonly DbErrorCode[] }
  }
}

// Table-wide, unlike the settle refetch, which covers only reads the written rows match: a refresh
// skipped on a read no pending write matches is lost. Stays true through a write's own onSettled,
// after its refetch has already fired.
export const isSyncing = (client: QueryClient, table: Table) =>
  client.isMutating({ predicate: (m) => m.meta?.syncs === table }) > 0

// TkDodo's overlapping-writes pattern, applied to every mutation tagged `meta.syncs`: cancel the
// reads a write's rows land in, so a stale in-flight response can't overwrite it, and refetch them
// once the table's last overlapping write settles.
export function createQueryClient() {
  const pending = new Map<string, { count: number; rows: unknown[] }>()
  // Released once per write: the cache onSettled can run twice (when the mutation's own onSettled
  // throws), and clear() drops a pending write without settling it.
  const counted = new WeakSet<Mutation<unknown, unknown, unknown, unknown>>()
  const showing =
    (table: string, rows: unknown[]) =>
    ({ queryKey }: Query) => {
      const k = decode(queryKey)
      if (k?.table !== table) return false
      const filter = PostgrestFilter.fromQuery(k.queryKey)
      return rows.some((r) => filter.applyFilters(r))
    }
  // Holds only the reads a pending write's settle refetch will cover, so none is skipped for good.
  const idle = (query: Query) => {
    const table = decode(query.queryKey)?.table ?? ''
    const sync = pending.get(table)
    return !sync || !showing(table, sync.rows)(query)
  }
  const release = (mutation: Mutation<unknown, unknown, unknown, unknown>) => {
    if (!counted.delete(mutation)) return
    const table = mutation.meta?.syncs
    const sync = table && pending.get(table)
    if (!sync || --sync.count > 0) return
    pending.delete(table)
    void client.invalidateQueries({ predicate: showing(table, sync.rows), refetchType: 'all' })
  }

  const mutationCache = new MutationCache({
    onError: (error, _variables, _result, mutation) =>
      reportClientError(error, mutation.meta?.handled),
    onMutate: (variables, mutation) => {
      const table = mutation.meta?.syncs
      if (!table) return
      counted.add(mutation)
      const rows = [variables].flat()
      const sync = pending.get(table) ?? { count: 0, rows: [] }
      pending.set(table, { count: sync.count + 1, rows: [...sync.rows, ...rows] })
      return client.cancelQueries({ predicate: showing(table, rows) })
    },
    onSettled: (_data, _error, _variables, _context, mutation) => release(mutation),
  })
  mutationCache.subscribe((e) => e.type === 'removed' && release(e.mutation))

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: (error) => reportClientError(error) }),
    mutationCache,
    defaultOptions: {
      queries: { refetchOnMount: idle, refetchOnWindowFocus: idle, refetchOnReconnect: idle },
    },
  })
  return client
}
