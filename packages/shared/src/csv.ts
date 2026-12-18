import type { DancerDetails } from './types.ts'

// The entry form's other columns; present when any of them is filled in
export interface CompetitorCsvDetails {
  province: string
  coachName: string
  dancers: DancerDetails[]
}

export interface CompetitorCsvRow {
  names: string[]
  teamName: string
  // The line of the file it came from, so a skipped row is reported where the spreadsheet shows it
  line?: number
  details?: CompetitorCsvDetails
}

// Reads CSV the way spreadsheets write it: quoted fields may hold commas, line breaks and "" for a quote
// Blank lines are dropped unless keepBlank is set, which keeps every line so rows stay numbered as the spreadsheet shows them
export function parseCsv(text: string, keepBlank = false): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endCell = () => {
    row.push(cell.trim())
    cell = ''
  }
  const endRow = () => {
    endCell()
    if (keepBlank || row.some((c) => c !== '')) rows.push(row)
    row = []
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      endCell()
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      endRow()
    } else {
      cell += ch
    }
  }
  if (cell !== '' || row.length > 0) endRow()
  return rows
}

// Reads "Dancer, Partner, Team" lines; the partner is empty for a solo dancer. Further columns follow the entry form:
// Province, Coach, then for the dancer and for the partner: Date of birth, Contact no.,
// Email, Address. Lines starting with # are notes and are skipped, like blank lines.
export function parseCompetitorCsv(text: string): CompetitorCsvRow[] {
  const lines = parseCsv(text, true)
    .map((cells, i) => ({ cells, line: i + 1 }))
    .filter(({ cells }) => cells.some((c) => c !== '') && !cells[0]!.startsWith('#'))
  if (lines[0]?.cells[0]?.toLowerCase().startsWith('dancer')) lines.shift()
  return lines.map(({ cells, line }) => {
    const [first = '', second = '', team = '', province = '', coachName = ''] = cells
    const names = [first, second].filter(Boolean)
    const dancer = (from: number): DancerDetails => ({
      birthDate: cells[from] ?? '',
      phone: cells[from + 1] ?? '',
      email: cells[from + 2] ?? '',
      address: cells[from + 3] ?? '',
    })
    const row: CompetitorCsvRow = { names, teamName: team, line }
    if (cells.slice(3).some((c) => c !== '')) {
      row.details = {
        province,
        coachName,
        dancers: [dancer(5), dancer(9)].slice(0, Math.max(names.length, 1)),
      }
    }
    return row
  })
}
