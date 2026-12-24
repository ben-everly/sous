import { describe, expect, it } from 'vitest'
import { configure } from './config'

const NOW = new Date('2026-03-04T23:30:05Z')
const OUT = 'supabase/migrations/20260304233005_myplate_recipes.sql'

describe('configure', () => {
  it('defaults to the flat group of the captured corpus', () => {
    expect(configure([], NOW)).toEqual({
      config: { pages: 'data/myplate/pages/flat', out: OUT },
    })
  })

  it('parses any directory of pages, not just one laid out by capture', () => {
    expect(configure(['--dir', '/tmp/hand-picked'], NOW)).toEqual({
      config: { pages: '/tmp/hand-picked', out: OUT },
    })
  })

  it('stamps the default migration name in UTC, not local time', () => {
    expect(configure([], new Date('2026-03-04T23:30:05Z'))).toMatchObject({ config: { out: OUT } })
    expect(configure([], new Date('2026-12-31T23:59:59Z'))).toMatchObject({
      config: { out: 'supabase/migrations/20261231235959_myplate_recipes.sql' },
    })
  })

  it('writes to --out unchanged when given', () => {
    expect(configure(['--out', '/tmp/x.sql'], NOW)).toMatchObject({ config: { out: '/tmp/x.sql' } })
  })

  it('reports an unknown flag rather than parsing on', () => {
    expect(configure(['--nope'], NOW)).toMatchObject({ errors: expect.any(Array) })
  })

  it('rejects an empty directory', () => {
    expect(configure(['--dir', '  '], NOW)).toEqual({ errors: ['--dir must be a directory'] })
  })

  it('rejects an empty seed path', () => {
    expect(configure(['--out', '  '], NOW)).toEqual({ errors: ['--out must be a file path'] })
  })

  it('asks for help', () => {
    expect(configure(['--help'], NOW)).toEqual({ help: true })
  })
})
