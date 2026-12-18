import { describe, expect, it } from 'vitest'
import { parseCompetitorCsv } from './csv.ts'

describe('parseCompetitorCsv', () => {
  it('reads solo and couple rows and skips the header and blank lines', () => {
    const rows = parseCompetitorCsv('Dancer 1,Dancer 2,Team\r\nMia Cruz,,Naga Dance Academy\n\nAna Uy, Leo Co ,Legazpi Ballroom Club\n')
    expect(rows).toEqual([
      { names: ['Mia Cruz'], teamName: 'Naga Dance Academy', line: 2 },
      { names: ['Ana Uy', 'Leo Co'], teamName: 'Legazpi Ballroom Club', line: 4 },
    ])
  })

  it('keeps commas, quotes and line breaks inside quoted fields', () => {
    const rows = parseCompetitorCsv('"Cruz, Mia",,"Naga ""Elite"", Dance Academy"\n"Ana\nUy",Leo Co,Team')
    expect(rows).toEqual([
      { names: ['Cruz, Mia'], teamName: 'Naga "Elite", Dance Academy', line: 1 },
      { names: ['Ana\nUy', 'Leo Co'], teamName: 'Team', line: 2 },
    ])
  })

  it('skips notes starting with # and numbers rows by their line in the file', () => {
    const rows = parseCompetitorCsv('"# Import competitors, a guide"\n#\nDancer,Partner,Team\n\nMia Cruz,,Naga Dance Academy\n')
    expect(rows).toEqual([{ names: ['Mia Cruz'], teamName: 'Naga Dance Academy', line: 5 }])
  })

  it('returns nothing for an empty file', () => {
    expect(parseCompetitorCsv('')).toEqual([])
  })
})
