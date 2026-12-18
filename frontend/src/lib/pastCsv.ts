import { PAST_SHEETS, parseCsv, pastCsvTemplate, pastMarker, type PastRow, type PastSheet, type PastWorkbook } from '@bis/shared'

const isNote = (row: string[]) => row.every((c) => c === '') || row[0]!.startsWith('#')

// Reads the one CSV into the sheets the server checks. A section starts with a line such as [Events], then its column
// titles, then its rows. Notes and blank lines are skipped but still counted, so a row is reported on the line the
// spreadsheet shows it.
export function readPastCsv(text: string): PastWorkbook['sheets'] {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''), true)
  const sheets: PastWorkbook['sheets'] = {}
  let sheet: PastSheet | null = null
  let list: PastRow[] = []
  let columns: string[] | null = null
  rows.forEach((row, line) => {
    const marker = /^\[(.+)\]$/.exec(row[0] ?? '')
    if (marker && row.slice(1).every((c) => c === '')) {
      const found = PAST_SHEETS.find((name) => name.toLowerCase() === marker[1]!.trim().toLowerCase())
      if (!found) throw new Error(`Line ${line + 1}: "${row[0]}" is not a section. Use ${PAST_SHEETS.map(pastMarker).join(', ')}.`)
      if (sheets[found]) throw new Error(`Line ${line + 1}: ${pastMarker(found)} appears twice.`)
      sheet = found
      list = sheets[found] = []
      columns = null
      return
    }
    if (isNote(row)) {
      if (columns) list.push({})
      return
    }
    if (!sheet) throw new Error(`Line ${line + 1}: start each section with its name in square brackets, such as ${pastMarker('Events')}.`)
    if (!columns) {
      columns = row.map((h) => h.toLowerCase().replace(/\s+/g, '_'))
      // The lines above the first row count too, so the rows after them keep their line numbers
      list.push(...Array.from({ length: line }, (): PastRow => ({})))
      return
    }
    const out: PastRow = {}
    columns.forEach((column, i) => {
      if (column) out[column] = row[i] ?? ''
    })
    list.push(out)
  })
  if (Object.keys(sheets).length === 0) throw new Error('No sections found. Download the template to see how the file is laid out.')
  return sheets
}

export const pastTemplate = (): Blob => new Blob([pastCsvTemplate()], { type: 'text/csv;charset=utf-8' })
