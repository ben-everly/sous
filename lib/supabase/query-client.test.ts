import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { encode } from '@supabase-cache-helpers/postgrest-react-query'
import {
  focusManager,
  MutationObserver,
  onlineManager,
  QueryObserver,
  type QueryClient,
} from '@tanstack/react-query'
import type { Database } from '@/types/database.types'
import { NO_ROW } from '@/lib/data/db-errors'
import { reportClientError } from '@/lib/data/report-client-error'
import { createQueryClient, isSyncing } from './query-client'

vi.mock('@/lib/data/report-client-error')

const sb = createClient<Database>('http://localhost:54321', 'anon')
const kitchen = (id: string) => encode(sb.from('kitchens').select('id').eq('id', id), false)
const slot = (id: string) => encode(sb.from('meal_plan_slots').select('id').eq('id', id), false)

const deferred = <T = unknown>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)))
  return { promise, resolve, reject }
}

let client: QueryClient
let reads: Map<string, { calls: number; signals: AbortSignal[]; hold: boolean }>

const read = (queryKey: string[], hold = false) => {
  const r = { calls: 0, signals: [] as AbortSignal[], hold }
  reads.set(queryKey.join('|'), r)
  void client.prefetchQuery({
    queryKey,
    queryFn: ({ signal }) => {
      r.calls++
      r.signals.push(signal)
      return r.hold ? new Promise(() => {}) : Promise.resolve([])
    },
  })
  return r
}
const observe = (queryKey: string[]) => {
  const r = read(queryKey)
  return new QueryObserver(client, {
    queryKey,
    queryFn: () => (r.calls++, Promise.resolve([])),
  }).subscribe(() => {})
}
const calls = (queryKey: string[]) => reads.get(queryKey.join('|'))!.calls

const write = (
  variables: unknown,
  syncs?: 'kitchens' | 'meal_plan_slots',
  onMutate?: () => void,
) => {
  const d = deferred()
  const m = new MutationObserver<unknown, unknown, unknown>(client, {
    mutationFn: () => d.promise,
    meta: syncs && { syncs },
    onMutate,
  })
  const done = m.mutate(variables).catch(() => {})
  return { ...d, done }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  client = createQueryClient()
  client.mount()
  reads = new Map()
})
afterEach(() => {
  client.unmount()
  client.clear()
  focusManager.setFocused(undefined)
  onlineManager.setOnline(true)
})

describe('createQueryClient write sync', () => {
  it("cancels only the in-flight reads a tagged write's rows match", async () => {
    const a = read(kitchen('a'), true)
    const b = read(kitchen('b'), true)
    const s = read(slot('a'), true)
    await flush()

    write({ id: 'a' }, 'kitchens')
    await flush()

    expect(a.signals[0].aborted).toBe(true)
    expect(b.signals[0].aborted).toBe(false)
    expect(s.signals[0].aborted).toBe(false)
  })

  it("has cancelled by the time the mutation's own onMutate runs", async () => {
    const a = read(kitchen('a'), true)
    await flush()
    let abortedAtMutate: boolean | undefined
    write({ id: 'a' }, 'kitchens', () => void (abortedAtMutate = a.signals[0].aborted))
    await flush()
    expect(abortedAtMutate).toBe(true)
  })

  it('overlapping writes refetch once, after the last settles, covering both rows', async () => {
    const unsubscribe = observe(kitchen('a'))
    read(kitchen('b'))
    await flush()
    const before = [calls(kitchen('a')), calls(kitchen('b'))]

    const w1 = write({ id: 'a' }, 'kitchens')
    const w2 = write([{ id: 'b' }], 'kitchens')
    w1.resolve(null)
    await w1.done
    await flush()
    expect([calls(kitchen('a')), calls(kitchen('b'))]).toEqual(before)

    w2.resolve(null)
    await w2.done
    await flush()
    expect([calls(kitchen('a')), calls(kitchen('b'))]).toEqual(before.map((n) => n + 1))
    unsubscribe()
  })

  it('overlapping writes settling in the same tick refetch once', async () => {
    read(kitchen('a'))
    await flush()
    const before = calls(kitchen('a'))

    const w1 = write({ id: 'a' }, 'kitchens')
    const w2 = write({ id: 'a' }, 'kitchens')
    await flush()
    w1.resolve(null)
    w2.resolve(null)
    await Promise.all([w1.done, w2.done])
    await flush()
    expect(calls(kitchen('a'))).toBe(before + 1)
  })

  it('a rejected tagged write still refetches', async () => {
    read(kitchen('a'))
    await flush()
    const before = calls(kitchen('a'))

    const w = write({ id: 'a' }, 'kitchens')
    w.reject(new Error('boom'))
    await w.done
    await flush()
    expect(calls(kitchen('a'))).toBe(before + 1)

    // Decremented to 0: the next write refetches again on its own.
    const w2 = write({ id: 'a' }, 'kitchens')
    w2.resolve(null)
    await w2.done
    await flush()
    expect(calls(kitchen('a'))).toBe(before + 2)
  })

  it.each([
    ['focus', () => (focusManager.setFocused(false), focusManager.setFocused(true))],
    ['reconnect', () => (onlineManager.setOnline(false), onlineManager.setOnline(true))],
  ])('holds %s refetches of the reads a pending tagged write covers', async (_, trigger) => {
    const unsubscribeA = observe(kitchen('a'))
    const unsubscribeB = observe(kitchen('b'))
    await flush()
    await client.invalidateQueries({ queryKey: ['postgrest'], refetchType: 'none' })
    const before = [calls(kitchen('a')), calls(kitchen('b'))]

    const w = write({ id: 'a' }, 'kitchens')
    await flush()
    trigger()
    await flush()
    expect([calls(kitchen('a')), calls(kitchen('b'))]).toEqual([before[0], before[1] + 1])

    w.resolve(null)
    await w.done
    await flush()
    expect(calls(kitchen('a'))).toBe(before[0] + 1)
    unsubscribeA()
    unsubscribeB()
  })

  it('an observer mounting while a tagged write is pending reuses cached data', async () => {
    read(kitchen('a'))
    await flush()
    const before = calls(kitchen('a'))

    const w = write({ id: 'a' }, 'kitchens')
    await flush()
    const unsubscribe = new QueryObserver(client, {
      queryKey: kitchen('a'),
      queryFn: () => (reads.get(kitchen('a').join('|'))!.calls++, Promise.resolve([])),
    }).subscribe(() => {})
    await flush()
    expect(calls(kitchen('a'))).toBe(before)

    w.resolve(null)
    await w.done
    unsubscribe()
  })

  it('a pending write dropped by clear() no longer holds focus refetches', async () => {
    write({ id: 'a' }, 'kitchens')
    await flush()
    client.clear()

    const unsubscribe = observe(kitchen('a'))
    await flush()
    await client.invalidateQueries({ queryKey: kitchen('a'), refetchType: 'none' })
    const before = calls(kitchen('a'))
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await flush()
    expect(calls(kitchen('a'))).toBe(before + 1)
    unsubscribe()
  })

  it('a write whose own onSettled throws releases only its own count', async () => {
    read(kitchen('a'))
    await flush()
    const before = calls(kitchen('a'))

    const d = deferred()
    let threw = false
    const done = new MutationObserver<unknown, unknown, unknown>(client, {
      mutationFn: () => d.promise,
      meta: { syncs: 'kitchens' },
      // Thrown on the success path only; the error-path rethrow would surface as unhandled.
      onSettled: () => {
        if (threw) return
        threw = true
        throw new Error('boom')
      },
    })
      .mutate({ id: 'a' })
      .catch(() => {})
    const w2 = write({ id: 'a' }, 'kitchens')
    d.resolve(null)
    await done
    await flush()
    expect(calls(kitchen('a'))).toBe(before)

    w2.resolve(null)
    await w2.done
    await flush()
    expect(calls(kitchen('a'))).toBe(before + 1)
  })

  it('an untagged mutation changes nothing', async () => {
    const a = read(kitchen('a'), true)
    const unsubscribe = observe(kitchen('b'))
    await flush()
    await client.invalidateQueries({ queryKey: kitchen('b'), refetchType: 'none' })
    const before = calls(kitchen('b'))

    const w = write({ id: 'a' })
    await flush()
    expect(a.signals[0].aborted).toBe(false)
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await flush()
    expect(calls(kitchen('b'))).toBe(before + 1)

    w.resolve(null)
    await w.done
    await flush()
    expect(a.calls).toBe(1)
    expect(calls(kitchen('b'))).toBe(before + 1)
    unsubscribe()
  })
})

describe('isSyncing', () => {
  it('is true while a tagged write is pending, false once settled', async () => {
    const w = write({ id: 'a' }, 'kitchens')
    await flush()
    expect(isSyncing(client, 'kitchens')).toBe(true)

    w.resolve(null)
    await w.done
    await flush()
    expect(isSyncing(client, 'kitchens')).toBe(false)
  })

  it('ignores writes tagged for another table or untagged', async () => {
    write({ id: 'a' }, 'meal_plan_slots')
    write({ id: 'b' })
    await flush()
    expect(isSyncing(client, 'kitchens')).toBe(false)
  })
})

describe('error reporting', () => {
  it("passes a failing mutation's meta.handled to reportClientError", async () => {
    const error = { code: NO_ROW }
    await new MutationObserver<unknown, unknown, unknown>(client, {
      mutationFn: () => Promise.reject(error),
      meta: { handled: [NO_ROW] },
    })
      .mutate({ id: 'a' })
      .catch(() => {})
    expect(reportClientError).toHaveBeenCalledWith(error, [NO_ROW])
  })

  it('passes only the error for a failing query', async () => {
    const error = new Error('boom')
    await client
      .fetchQuery({ queryKey: ['q'], queryFn: () => Promise.reject(error), retry: false })
      .catch(() => {})
    expect(reportClientError).toHaveBeenCalledWith(error)
  })
})
