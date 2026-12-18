// Replaces the old test data with a small fresh set, through the real API (server must be running):
//   10 adjudicators (A to J), the last three not counted; one past competition imported with marks;
//   one competition, "BIS Practice Competition", ready to be marked by hand (nothing started yet).
//
//   pnpm --filter @bis/backend db:clean-slate -- --yes       (first: removes competitions, teams, coaches, athletes)
//   node --import tsx scripts/fresh-test-data.mjs [server address]
import { samplePhoto } from '@bis/shared'
import { sampleCompetitionImage } from '../src/db/seed.ts'

const BASE = process.argv[2] ?? 'http://localhost:4000'
const PASSWORD = 'bis2026'
const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
const log = (...a) => console.log(...a)

async function post(path, body, cookie) {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${path}: ${r.status} ${j.error ?? ''}`)
  return { j, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] }
}
const call = async (name, args = [], cookie) => (await post('/api/call/' + name, { args }, cookie)).j.data
const staff = async (user) => (await post('/api/auth/staff', { username: `${user}@sample.example`, password: PASSWORD })).cookie

const admin = await staff('admin')
const sec = await staff('secretariat')
const scr = await staff('scrutineer')

// ------------------------------------------------------------------------------------------------ adjudicators
for (const a of (await call('getAdjudicators', [], admin)).filter((x) => !x.retired)) await call('deleteAdjudicator', [a.id, true], admin)
const NAMES = [
  'Lorenzo V. Aguilar', 'Patricia M. Dizon', 'Ramon T. Hernandez', 'Celeste B. Ilagan', 'Victor L. Manalo',
  'Rowena S. Panganiban', 'Dionisio C. Quizon', 'Helena P. Sarmiento', 'Alfredo G. Tabora', 'Marissa D. Villanueva',
]
const LETTERS = 'ABCDEFGHIJ'
const adjudicators = []
for (const [i, name] of NAMES.entries()) {
  adjudicators.push(await call('createAdjudicator', [{ name, letter: LETTERS[i], photo: samplePhoto(name), counted: i < 7 }], admin))
}
log('adjudicators: A to G counted, H to J not counted')

// ------------------------------------------------------------------------------------------------ the past competition
const rng = (seed) => () => ((seed = (seed + 0x6d2b79f5) | 0), (Math.imul(seed ^ (seed >>> 15), 1 | seed) ^ 0) / 2 ** 32 + 0.5)
const rand = rng(7)
const skill = new Map()
const q = (key) => (skill.has(key) ? skill.get(key) : (skill.set(key, rand() * 10), skill.get(key)))

const PAST_PEOPLE = [
  ['Anton Reyes', 'Bea Lacson'], ['Carlo Madrid', 'Dana Abad'], ['Elio Ong', 'Faye Dayao'],
  ['Gino Yulo', 'Hana Cruz'], ['Ian Soriano', 'Jana Tabuena'], ['Kent Ubaldo', 'Lara Pelayo'],
]
const PAST_SOLOS = ['Mika Alonzo', 'Nico Bagasbas', 'Olive Cordial', 'Paolo Espiritu', 'Rina Fuentes', 'Sam Gamboa']
const PAST_TEAMS = ['Tabaco Dance Circle', 'Pili Rhythm Club', 'Iriga Step Society']
const past = { Competition: [], Events: [], Competitors: [], Adjudicators: [], Marks: [], Placings: [] }
past.Competition.push({ name: 'Naga Dancesport Open 2026', date: '2026-03-14', venue: 'Naga City Coliseum, Naga City', organizer: 'Camarines Sur Dancesport Association', executor: 'BIS Scrutineering Team' })
past.Events.push(
  { event_no: '1', age_group: 'Junior I', class: 'D', discipline: 'latin', dances: 'cha_cha_cha, rumba, jive', solo: 'no', kind: '', province: '', uses_points: 'yes' },
  { event_no: '2', age_group: 'Juvenile 2', class: 'E1', discipline: 'standard', dances: 'waltz, quickstep', solo: 'yes', kind: '', province: '', uses_points: 'yes' },
)
PAST_PEOPLE.forEach(([a, b], i) => past.Competitors.push({ back_number: String(11 + i), name_1: a, name_2: b, team: PAST_TEAMS[i % 3], birth_date: '' }))
PAST_SOLOS.forEach((a, i) => past.Competitors.push({ back_number: String(21 + i), name_1: a, name_2: '', team: PAST_TEAMS[i % 3], birth_date: '' }))
for (const [i, name] of NAMES.slice(0, 5).entries()) past.Adjudicators.push({ letter: LETTERS[i], name })
const dancesOf = { 1: ['cha_cha_cha', 'rumba', 'jive'], 2: ['waltz', 'quickstep'] }
const fieldOf = { 1: [11, 12, 13, 14, 15, 16], 2: [21, 22, 23, 24, 25, 26] }
for (const n of [1, 2]) {
  for (const dance of dancesOf[n]) {
    for (let j = 0; j < 5; j++) {
      const order = fieldOf[n].map((bn) => [bn, q(`${n}-${bn}`) + (rand() - 0.5) * 3]).sort((x, y) => y[1] - x[1]).map((p) => p[0])
      order.forEach((bn, place) => past.Marks.push({ event_no: String(n), round: 'final', adjudicator: LETTERS[j], back_number: String(bn), dance, mark: String(place + 1) }))
    }
  }
}
const book = { sheets: past, image: sampleCompetitionImage() }
const trial = await call('importPastCompetition', [book, true], admin)
if (trial.errors.length > 0) throw new Error('Past import refused:\n' + trial.errors.map((e) => `  ${e.sheet} row ${e.row}: ${e.message}`).join('\n'))
const done = await call('importPastCompetition', [book, false], admin)
log('past competition imported:', done.competitionName, JSON.stringify(done.counts), done.warnings.length ? `(${done.warnings.length} warnings)` : '')

// ------------------------------------------------------------------------------------------------ the competition to mark by hand
const comp = await call('saveCompetition', [{
  name: 'BIS Practice Competition',
  date: today,
  venue: 'Naga City Coliseum, Naga City',
  organizer: 'BIS Scrutineering Team',
  executor: 'BIS Scrutineering Team',
  entryDeadline: today,
  feeDeadline: today,
  image: sampleCompetitionImage(),
  paymentRequired: true,
  holdResults: false,
}], admin)

const EVENTS = [
  { number: 1, ageGroup: 'juvenile_2', class: 'E1', discipline: 'latin', dances: ['cha_cha_cha', 'rumba', 'jive'], isSolo: true, kind: 'standard' },
  { number: 2, ageGroup: 'junior_1', class: 'D', discipline: 'standard', dances: ['waltz', 'tango', 'quickstep'], isSolo: false, kind: 'standard' },
]
const event = {}
for (const e of EVENTS) event[e.number] = await call('saveEvent', [comp.id, e], admin)
for (const [name, solo, amount, late] of [['Solo', true, 400, 500], ['Couple', false, 700, 800]]) {
  await call('saveCompetitionFee', [comp.id, { name, amount, extra: 200, late, eventIds: EVENTS.filter((e) => e.isSolo === solo).map((e) => event[e.number].id) }], admin)
}
const everyone = adjudicators.map((a) => a.id)
for (const e of EVENTS) await call('setPanel', [event[e.number].id, everyone], admin)
await call('generatePins', [comp.id], admin)

const TEAMS = [['Naga Rhythm Studio', 'Marites Villareal'], ['Legazpi Dance Collective', 'Joel Santillan'], ['Sorsogon Star Dancers', 'Amparo Reyes'], ['Daet Ballroom Team', 'Cecile Tolentino']]
const teams = []
const coaches = []
for (const [name, coach] of TEAMS) {
  teams.push(await call('saveTeam', [{ name, contactName: coach, contactEmail: `${name.split(' ')[0].toLowerCase()}@practice.example`, contactPhone: '0917 555 0100' }], sec))
  coaches.push(await call('saveCoach', [{ name: coach, email: `${coach.split(' ')[0].toLowerCase()}@practice.example`, phone: '0918 555 0200', memberYear: 2026, summitYear: 2026, memberMonth: 3, summitPeriod: 'Q1 2026', summits: ['2026-02-01'] }], sec))
}

const SOLOS = ['Aira Alonzo', 'Bea Bagasbas', 'Carlo Cordial', 'Dino Dayao', 'Ella Espiritu', 'Franco Fuentes']
const COUPLES = [
  ['Gwen Gamboa', 'Hugo Hernando'], ['Isla Ibarra', 'Jules Jimenez'], ['Kira Lacson', 'Luis Madrid'], ['Mara Nolasco', 'Nico Ong'],
  ['Olga Pelayo', 'Pio Quiambao'], ['Rina Rosales', 'Sean Soriano'], ['Tess Tabuena', 'Uriel Ubaldo'], ['Vera Vasquez', 'Wes Yulo'],
  ['Xia Zamora', 'Yani Abad'], ['Zoe Bautista', 'Ariel Cruz'], ['Brent Dizon', 'Cleo Estrada'], ['Dana Fabian', 'Eli Garcia'],
]
const dancer = (i, year) => ({ birthDate: `${year}-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + ((i * 3) % 27)).padStart(2, '0')}`, gender: i % 2 === 0 ? 'female' : 'male', address: `${10 + i} Rizal St, Naga City`, email: `dancer${i}@practice.example`, phone: `0917 555 ${1000 + i * 13}` })
let i = 0
const methods = ['gcash', 'maya', 'bank', 'cash']
let pay = 0
const enter = async (names, years, n) => {
  const t = i % teams.length
  const row = await call('createCompetitor', [{ names, teamId: teams[t].id, details: { province: 'Camarines Sur', coachId: coaches[t].id, dancers: names.map((_, k) => dancer(i + k, years[k % years.length])), memberYear: 2026 } }], sec)
  const method = methods[pay++ % methods.length]
  await call('registerCompetitor', [{ competitorId: row.id, eventIds: [event[n].id], method, reference: method === 'cash' ? '' : `${method.toUpperCase()}${300000 + pay * 41}` }], sec)
  i++
}
for (const name of SOLOS) await enter([name], [2015, 2016], 1)
for (const pair of COUPLES) await enter(pair, [2013, 2014], 2)
await call('assignBackNumbers', [comp.id], sec)

await call('planRounds', [comp.id], scr)
await call('setEventRounds', [event[1].id, [{ type: 'final', recall: null }]], sec)
await call('setEventRounds', [event[2].id, [{ type: 'semi_final', recall: 6 }, { type: 'final', recall: null }]], sec)
await call('setProgramStart', [comp.id, '08:00'], sec)
await call('generateProgram', [comp.id], sec)
await call('assignBackNumbers', [comp.id], sec)

// ------------------------------------------------------------------------------------------------ what to hand over
const pins = new Map((await call('getAdjudicatorPins', [comp.id], admin)).map((p) => [p.adjudicatorId, p.pin]))
log('\nPINs for BIS Practice Competition (sign in at /adjudicator):')
for (const a of adjudicators) log(`  ${a.letter}  ${a.name.padEnd(24)} ${pins.get(a.id)}  ${a.counted === false ? '(not counted)' : ''}`)
log('\ndone')
