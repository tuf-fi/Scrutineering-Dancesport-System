// Importing a competition that was run before the system existed: one workbook, one sheet per kind of row.
// Every cell arrives as trimmed text; the server checks and reads it.

export const PAST_SHEETS = ['Competition', 'Events', 'Competitors', 'Entries', 'Adjudicators', 'Rounds', 'Marks', 'Placings'] as const
export type PastSheet = (typeof PAST_SHEETS)[number]

export const PAST_COLUMNS: Record<PastSheet, readonly string[]> = {
  Competition: ['name', 'date', 'venue', 'organizer', 'executor'],
  Events: ['event_no', 'age_group', 'class', 'discipline', 'dances', 'solo', 'kind', 'province', 'uses_points'],
  Competitors: ['back_number', 'name_1', 'name_2', 'team', 'birth_date'],
  Entries: ['event_no', 'back_number'],
  Adjudicators: ['letter', 'name'],
  Rounds: ['event_no', 'round', 'back_number'],
  Marks: ['event_no', 'round', 'adjudicator', 'back_number', 'dance', 'mark'],
  Placings: ['event_no', 'back_number', 'place'],
}

export const PAST_HELP: Record<PastSheet, string> = {
  Competition: 'One row: the name, the date (YYYY-MM-DD), the venue and the organizer. The executor is optional.',
  Events: 'One row per event. Dances are listed with commas, such as waltz, tango. Solo is yes or no. Kind and province are optional.',
  Competitors: 'One row per couple or solo dancer. The back number is the one worn that day; name 2 is empty for a solo dancer.',
  Entries: 'Optional. Who entered which event. Dancers named in the Rounds, Marks or Placings sheets are entered automatically.',
  Adjudicators: 'The adjudicators of that competition, with the letter printed on the sheets.',
  Rounds: 'Who danced each round: one row per round and back number. Needed for every round of an event that has marks.',
  Marks: 'One row per mark. X in a round before the final; a placing (1, 2, 3...) in the final. Every dance has its own rows.',
  Placings: 'Optional. The printed final placing of each back number. It is kept as the record, and compared with the marks.',
}

// How each file works, and what each column holds; these become the notes at the top of every CSV
export const PAST_HOW: Record<PastSheet, string> = {
  Competition: 'The card photo is chosen on the page, not here. A competition with the same name and date cannot be imported twice.',
  Events: 'The event number ties the rows of the Entries, Rounds, Marks and Placings files to an event. An event needs marks or placings. Age group, class and kind must already exist in the system (Categories).',
  Competitors: 'The back number ties a dancer to the other files. A dancer who is in no event is left out. A new team is created; the same team and names as one already in the system join its history. A solo dancer can only be in a solo event.',
  Entries: 'Leave it out when the Rounds, Marks or Placings files already name every dancer.',
  Adjudicators: 'An adjudicator already in the system (same name) is reused; a new one takes this letter, or the next free letter when it is taken. The letter stays on the round as printed.',
  Rounds: 'Every dancer in a round must have been in the round before it, and the last round of an event must be the final. An event with only a final needs no rows here.',
  Marks: 'Every adjudicator marks every dancer in every dance. A final needs placings 1 to the number of dancers, once each. Before the final, every adjudicator marks the same number of X in every dance, fewer than the dancers in the round.',
  Placings: 'Where the marks place a dancer differently, the printed place is kept and the difference is shown as a warning. An event with no marks takes its results from here.',
}

// For each column: whether it is needed, what it holds, and what passes the check
type ColumnInfo = readonly [needed: 'Required' | 'Optional', holds: string, passes: string]

export const PAST_COLUMN_INFO: Record<PastSheet, Record<string, ColumnInfo>> = {
  Competition: {
    name: ['Required', 'The competition name.', 'Any text. The same name and date as a competition already in the system is refused.'],
    date: ['Required', 'The day it was held.', 'Year-month-day, such as 2024-03-16.'],
    venue: ['Required', 'Where it was held.', 'Any text.'],
    organizer: ['Required', 'Who organized it.', 'Any text.'],
    executor: ['Optional', 'Who ran it.', 'Any text.'],
  },
  Events: {
    event_no: ['Required', 'The number of the event.', 'A whole number from 1, used once.'],
    age_group: ['Required', "The event's age group.", 'The name or short name of an age group already in the system (Categories).'],
    class: ['Required', "The event's class.", 'The name of a class already in the system (Categories).'],
    discipline: ['Required', 'Latin or Standard.', 'latin or standard.'],
    dances: ['Required', 'The dances of the event.', 'Separated by commas, in quotes, such as "waltz, tango". Latin: samba, cha_cha_cha, rumba, paso_doble, jive. Standard: waltz, tango, viennese_waltz, foxtrot, quickstep. They must belong to the discipline, and none may repeat.'],
    solo: ['Optional', 'Whether it is a solo event.', 'yes or no (also y, n, true, false, 1, 0). Empty means no.'],
    kind: ['Optional', 'The kind of event.', 'A kind already in the system, by name. Empty means the standard kind.'],
    province: ['Optional', 'The province the event is closed to.', 'Any text.'],
    uses_points: ['Optional', 'Whether it counts for ranking points.', 'yes or no. Empty means yes.'],
  },
  Competitors: {
    back_number: ['Required', 'The number worn that day.', 'A whole number from 1, used once in the file.'],
    name_1: ['Required', 'The dancer.', 'Any text.'],
    name_2: ['Optional', 'The partner.', 'Any text. Empty for a solo dancer. A solo dancer can only be in a solo event, and a couple only in a couple event.'],
    team: ['Required', 'The team they danced for.', 'Any text. A team not in the system is created. The same team and names as one already there join its history.'],
    birth_date: ['Optional', 'The birth date.', 'Year-month-day, or empty.'],
  },
  Entries: {
    event_no: ['Required', 'The event entered.', 'An event_no listed in [Events].'],
    back_number: ['Required', 'The dancer entering.', 'A back_number listed in [Competitors].'],
  },
  Adjudicators: {
    letter: ['Required', 'The letter printed on the result sheets.', 'One letter, used once in the file.'],
    name: ['Required', 'The adjudicator.', 'Any text. A name already in the system (capitals, dots and commas ignored) is reused.'],
  },
  Rounds: {
    event_no: ['Required', 'The event.', 'An event_no listed in [Events].'],
    round: ['Required', 'The round that was danced.', 'round_1 to round_8, quarter_final, semi_final or final. The last round of an event must be the final.'],
    back_number: ['Required', 'A dancer who danced this round.', 'A back_number listed in [Competitors] who also danced the round before.'],
  },
  Marks: {
    event_no: ['Required', 'The event.', 'An event_no listed in [Events].'],
    round: ['Required', 'The round marked.', 'Named as in [Rounds]. It must be listed there, unless the event has only a final.'],
    adjudicator: ['Required', 'Who marked.', 'A letter listed in [Adjudicators].'],
    back_number: ['Required', 'The dancer marked.', 'A back_number who danced that round.'],
    dance: ['Required', 'The dance marked.', 'One of the dances of that event.'],
    mark: ['Required', 'The mark given.', 'X before the final. In the final, a placing: a whole number from 1, each used once per adjudicator and dance. Every adjudicator marks every dancer in every dance, with the same number of X in each dance of a round.'],
  },
  Placings: {
    event_no: ['Required', 'The event.', 'An event_no listed in [Events].'],
    back_number: ['Required', 'The dancer.', 'A back_number listed in [Competitors], once per event.'],
    place: ['Required', 'The printed final place.', 'A whole number from 1. Dancers who share a place use the same number. Where the marks give another place, the printed one is kept and a warning is shown.'],
  },
}

// The line that starts a section of the CSV, such as [Events]
export const pastMarker = (sheet: PastSheet): string => `[${sheet}]`

const WIDTH = 104
const quote = (line: string) => `"${line.replace(/"/g, '""')}"`

// Breaks text into lines of at most WIDTH, the later lines indented
function wrap(text: string, first: string, rest: string): string[] {
  const out: string[] = []
  let line = first
  let empty = true
  for (const word of text.split(/\s+/)) {
    if (!empty && line.length + 1 + word.length > WIDTH) {
      out.push(line)
      line = rest + word
    } else {
      line += (empty ? '' : ' ') + word
    }
    empty = false
  }
  out.push(line)
  return out
}

// The file to fill in. The top is the guide: what the import is for, how it works, and every column with what passes.
// Below the divider are only the columns. Lines starting with # are notes and are skipped when the file is read.
export function pastCsvTemplate(): string {
  const bar = '='.repeat(WIDTH)
  const guide: string[] = [
    bar,
    'PAST COMPETITION',
    ...wrap('Add a competition that was run before the system, with its marks, results and ranking points, so its records show like any other.', '', ''),
    bar,
    '',
    'WHAT THIS IMPORT IS FOR',
    ...wrap('Bring an earlier competition into BIS from its paper records. All of it is imported or none of it: the file is checked first, every problem is listed with its section and line, and nothing is saved until the whole file is clean.', '', ''),
    '',
    'HOW IT WORKS',
    ...[
      'One CSV holds everything. It is made of sections, one for each kind of row. A section starts with its name in square brackets, such as [Events], then its column titles, then one row for each record. Sections can be in any order.',
      'Only [Competition] and [Events] are always needed. [Entries] and [Placings] are optional.',
      'Records link by number: event_no ties a row to an event, and back_number ties a row to a dancer.',
      'The card photo is chosen on the page, not in the file.',
      'A problem is reported on its line in this file, so open the file the same way to find it.',
      'Lines starting with # are notes and are skipped. You can delete this guide; keep the section lines and the column titles.',
    ].flatMap((t) => wrap(t, '- ', '  ')),
    '',
    'SECTIONS AND COLUMNS',
    ...PAST_SHEETS.flatMap((sheet) => [
      '',
      pastMarker(sheet),
      ...wrap(`${PAST_HELP[sheet]} ${PAST_HOW[sheet]}`, '', ''),
      ...PAST_COLUMNS[sheet].flatMap((column) => {
        const [needed, holds, passes] = PAST_COLUMN_INFO[sheet][column]!
        return wrap(`${holds} Passes: ${passes}`, `  ${column.padEnd(13)} ${needed.padEnd(9)} `, ' '.repeat(26))
      }),
    ]),
    '',
    bar,
    'FILL IN BELOW. Only the columns. Add one row under the titles of each section you use.',
    bar,
  ]
  const columns = PAST_SHEETS.map((sheet) => `${pastMarker(sheet)}\n${PAST_COLUMNS[sheet].join(',')}\n`)
  return [...guide.map((l) => quote(l ? `# ${l}` : '#')), '', ...columns].join('\n')
}

export type PastRow = Record<string, string>

export interface PastWorkbook {
  sheets: Partial<Record<PastSheet, PastRow[]>>
  // The photo on the competition's card, as a data URL; the competition always has one
  image: string
}

export interface PastIssue {
  sheet: PastSheet | 'File'
  // The row as the spreadsheet numbers it (the header is row 1); 0 when it is about the sheet as a whole
  row: number
  message: string
}

export interface PastImportReport {
  // True once everything was saved; a trial run, or one with errors, keeps nothing
  imported: boolean
  errors: PastIssue[]
  // Things the marks and the printed sheet disagree on; the import still goes ahead
  warnings: PastIssue[]
  counts: { events: number; competitors: number; adjudicators: number; rounds: number; marks: number; results: number; newTeams: number; newAdjudicators: number }
  competitionName: string
}
