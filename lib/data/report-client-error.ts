import { DAY_LIMIT, KITCHEN_LIMIT, NO_ROW, SLOT_LIMIT, codeOf, type DbErrorCode } from './db-errors'

const HANDLED_AT_CALL_SITE = new Set<unknown>([NO_ROW, KITCHEN_LIMIT, SLOT_LIMIT, DAY_LIMIT])

// The single seam for reporting client-side data failures, wired to both the QueryClient's
// QueryCache.onError and MutationCache.onError: swap the console for real error reporting (e.g. Sentry)
// here rather than scattering logging across per-call-site catches. Reads are covered too — an initial
// load failure also surfaces as UI error status with a retry, but a post-load refetch failure would
// otherwise be silent.
// Before sending anywhere off-device, scrub: a PostgREST error's message/details/hint can carry row and
// column values, so report code plus a static category, not the raw fields.
export function reportClientError(error: unknown, handled?: readonly DbErrorCode[]) {
  const code = codeOf(error)
  if (HANDLED_AT_CALL_SITE.has(code)) return
  if ((handled as readonly unknown[] | undefined)?.includes(code)) return
  console.error(error)
}
