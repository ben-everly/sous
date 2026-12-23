export const KITCHEN_LIMIT = 'SC001'
export const SLOT_LIMIT = 'SC002'
export const DAY_LIMIT = 'SC003'
// PostgREST: a .single() call matched no rows.
export const NO_ROW = 'PGRST116'
export const UNIQUE_VIOLATION = '23505'
export const FK_VIOLATION = '23503'
export type DbErrorCode =
  | typeof KITCHEN_LIMIT
  | typeof SLOT_LIMIT
  | typeof DAY_LIMIT
  | typeof NO_ROW
  | typeof UNIQUE_VIOLATION
  | typeof FK_VIOLATION

export const codeOf = (error: unknown) =>
  typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined
