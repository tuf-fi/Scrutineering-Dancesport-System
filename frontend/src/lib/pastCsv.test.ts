import { PAST_COLUMNS, PAST_SHEETS, pastCsvTemplate } from '@bis/shared'
import { describe, expect, it } from 'vitest'
import { readPastCsv } from './pastCsv.ts'

describe('the past competition CSV', () => {
  it('reads back its own template, every section empty', () => {
    const sheets = readPastCsv(pastCsvTemplate())
    expect(Object.keys(sheets).sort()).toEqual([...PAST_SHEETS].sort())
    for (const rows of Object.values(sheets)) expect(rows.every((r) => Object.keys(r).length === 0)).toBe(true)
  })

  it('explains the import and every column at the top, and leaves only the columns below', () => {
    const text = pastCsvTemplate()
    const lines = text.split('\n')
    const guide = text
    expect(guide).toContain('WHAT THIS IMPORT IS FOR')
    expect(guide).toContain('HOW IT WORKS')
    for (const sheet of PAST_SHEETS) {
      expect(guide).toContain(`[${sheet}]`)
      for (const column of PAST_COLUMNS[sheet]) expect(guide).toMatch(new RegExp(`${column}\\s+(Required|Optional)\\s+\\S.*Passes: `))
    }
    expect(text).toContain('FILL IN BELOW')
    const below = lines.slice(lines.findLastIndex((l) => l.startsWith('"# ====')) + 1).filter((l) => l.trim() !== '')
    expect(below).toEqual(PAST_SHEETS.flatMap((sheet) => [`[${sheet}]`, PAST_COLUMNS[sheet].join(',')]))
  })

  it('reads sections in any order by their column titles, and keeps the line numbers', () => {
    const text = '\uFEFF"# note, with a comma"\r\n[Competitors]\r\nBack number,Name_1\r\n\r\n12," Ana, B. "\r\n,\r\n\r\n[competition]\r\n"# note"\r\nName,Date\r\nOld Open,2019-03-16\r\n'
    const sheets = readPastCsv(text)
    // Header on line 3, so a row is "row N" when it is on line N
    expect(sheets.Competitors).toEqual([{}, {}, {}, { back_number: '12', name_1: 'Ana, B.' }, {}, {}])
    expect(sheets.Competitors![3]).toBeDefined()
    expect(sheets.Competition).toEqual([...Array(9).fill({}), { name: 'Old Open', date: '2019-03-16' }])
  })

  it('says what is wrong with a file that is not laid out in sections', () => {
    expect(() => readPastCsv('name,date\nOld Open,2019-03-16\n')).toThrow('start each section')
    expect(() => readPastCsv('[Teams]\nname\n')).toThrow('not a section')
    expect(() => readPastCsv('[Events]\nevent_no\n[Events]\nevent_no\n')).toThrow('appears twice')
    expect(() => readPastCsv('# only notes\n')).toThrow('No sections')
  })
})
