import { afterEach, describe, expect, it, vi } from 'vitest'
import { NO_ROW, UNIQUE_VIOLATION } from './db-errors'
import { reportClientError } from './report-client-error'

afterEach(() => vi.restoreAllMocks())

describe('reportClientError', () => {
  it('logs a generic error to the console', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const err = new Error('boom')
    reportClientError(err)
    expect(spy).toHaveBeenCalledWith(err)
  })

  it('logs a PostgREST error that carries a fault code', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const err = { code: '23514', message: 'value too long' }
    reportClientError(err)
    expect(spy).toHaveBeenCalledWith(err)
  })

  it.each([
    ['no-row match', 'PGRST116'],
    ['kitchen limit', 'SC001'],
    ['slot limit', 'SC002'],
    ['day limit', 'SC003'],
  ])('logs a %s (%s) no mutation handles', (_, code) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const err = { code, message: 'unexpected' }
    reportClientError(err)
    expect(spy).toHaveBeenCalledWith(err)
  })

  it('ignores a code listed in handled', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    reportClientError({ code: UNIQUE_VIOLATION }, [UNIQUE_VIOLATION])
    expect(spy).not.toHaveBeenCalled()
  })

  it('logs a code not listed in handled', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const err = { code: UNIQUE_VIOLATION }
    reportClientError(err, [NO_ROW])
    expect(spy).toHaveBeenCalledWith(err)
  })
})
