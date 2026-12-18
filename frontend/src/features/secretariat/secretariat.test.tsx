import { Role } from '@bis/shared'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { competitorName } from '../../lib/format.ts'
import { currentCompetitionId } from '../../mocks/data/competitions.ts'
import { ageGroupOf, competitors } from '../../mocks/data/competitors.ts'
import { entries } from '../../mocks/data/entries.ts'
import { events } from '../../mocks/data/events.ts'
import { createCompetitor, getTeams } from '../../mocks/api.ts'
import { confirmDelete, renderApp } from '../../test-utils.tsx'

// The sample data is shared across tests in this file, so each test uses its own records

// Role queries are slow on a big table, and a test that polls them can time out when the machine is busy
const bodyRows = () => Array.from(document.querySelectorAll<HTMLElement>('tbody tr'))

// A competitor needs each dancer's date of birth, contact number, email and address
async function fillDetails(form: HTMLElement) {
  fireEvent.change(within(form).getByLabelText('Date of birth'), { target: { value: '2015-05-05' } })
  await userEvent.type(within(form).getByLabelText('Contact no.'), '0917 000 0000')
  await userEvent.type(within(form).getByLabelText('Email'), 'dancer@test.example')
  await userEvent.type(within(form).getByLabelText('Address'), 'Naga City')
}

describe('events', () => {
  it('lists events 10 at a time with entry counts, filters, and opens one', async () => {
    renderApp('/secretariat', Role.Secretariat)
    await screen.findByRole('link', { name: 'E1' })
    expect(bodyRows()).toHaveLength(10)
    expect(screen.getByText(/^1–10$/)).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText('Age group'), 'senior')
    await waitFor(() => expect(screen.queryByRole('link', { name: 'E1' })).not.toBeInTheDocument())
    expect(bodyRows().length).toBe(9)
    await userEvent.selectOptions(screen.getByLabelText('Age group'), 'all')

    await userEvent.click(await screen.findByRole('link', { name: 'E1' }))
    expect(await screen.findByRole('heading', { name: /^E1 / })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Heat list' })).toHaveAttribute('href', expect.stringMatching(/\/print\/heats\//))
    expect(screen.getByRole('link', { name: 'Recall list' })).toHaveAttribute('href', expect.stringMatching(/\/print\/recall\//))
  })

  it('scratches an entry after confirming, then restores it', async () => {
    renderApp('/secretariat', Role.Secretariat)
    await userEvent.click(await screen.findByRole('link', { name: 'E2' }))
    const scratch = (await screen.findAllByRole('button', { name: /^Scratch / }))[0]
    const name = scratch.getAttribute('aria-label')!.replace('Scratch ', '')

    await userEvent.click(scratch)
    const dialog = await screen.findByRole('dialog', { name: /^Scratch / })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Scratch' }))
    expect(await screen.findByText(`Scratched ${name}`)).toBeInTheDocument()

    await userEvent.click(await screen.findByRole('button', { name: `Restore ${name}` }))
    expect(await screen.findByText(`Restored ${name}`)).toBeInTheDocument()
  })
})

describe('athletes and their entries', () => {
  it('shows only the athletes entered in the chosen competition and event', async () => {
    renderApp('/secretariat/athletes', Role.Secretariat)
    await screen.findByRole('columnheader', { name: 'Team' })
    await waitFor(() => expect(bodyRows().length).toBe(10))
    const allCount = screen.getByText(/^Showing /).textContent

    const competition = screen.getByLabelText('Competition')
    await userEvent.selectOptions(competition, within(competition).getByRole('option', { name: 'Sorsogon Dancesport Open 2026' }))
    await screen.findByLabelText('Event')
    await screen.findByRole('columnheader', { name: 'Events' })
    await waitFor(() => expect(screen.getByText(/^Showing /).textContent).not.toBe(allCount))

    const event = screen.getByLabelText('Event')
    await waitFor(() => expect(within(event).getAllByRole('option').length).toBeGreaterThan(1))
    await userEvent.selectOptions(event, within(event).getAllByRole('option')[1])
    await waitFor(() => {
      const rows = bodyRows()
      expect(rows.length).toBeGreaterThan(0)
      for (const row of rows) expect(within(row).getAllByText(/E1/).length).toBeGreaterThan(0)
    })
  })

  it('adds an athlete with their entry, assigns the missing back number, and rejects a taken one', async () => {
    renderApp('/secretariat/athletes', Role.Secretariat)
    await userEvent.click(await screen.findByRole('button', { name: 'Add athlete' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add athlete' })

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add athlete' }))
    expect(await within(dialog).findByText('Choose a team.')).toBeInTheDocument()
    // The dancer's details are required, and the labels of required fields end in a red asterisk
    expect(within(dialog).getByText('Enter the date of birth.')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter a contact number.')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter an email.')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter the address.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Email')).toBeRequired()

    await userEvent.type(within(dialog).getByLabelText('Dancer'), 'Zed Testerson')
    const team = within(dialog).getByLabelText('Team')
    await userEvent.selectOptions(team, within(team).getAllByRole('option')[1])
    await fillDetails(dialog)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add athlete' }))
    expect(await screen.findByText('Added Zed Testerson')).toBeInTheDocument()

    // Back numbers belong to a competition, so they show once one is chosen and the athlete is entered in it
    const zed = competitors.find((c) => c.names[0] === 'Zed Testerson')!
    const event = events.find((e) => e.competitionId === currentCompetitionId && e.isSolo)!
    entries.push({ id: 'en-zed', eventId: event.id, competitorId: zed.id, scratched: false, paymentId: null })
    await userEvent.selectOptions(screen.getByLabelText('Competition'), currentCompetitionId)
    await userEvent.click(await screen.findByRole('button', { name: 'Assign 1 back number' }))
    expect(await screen.findByText('Assigned 1 back number')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Assign / })).not.toBeInTheDocument())

    await userEvent.type(screen.getByLabelText('Search athletes'), 'Zed Testerson')
    // The back number is set from the athlete's side panel, on the entry
    await userEvent.click((await screen.findAllByText('Zed Testerson'))[0]!)
    const panel = await screen.findByRole('dialog', { name: 'Zed Testerson' })
    await userEvent.click(within(panel).getByRole('button', { name: 'Set back number' }))
    const numberDialog = await screen.findByRole('dialog', { name: 'Back number' })
    const field = within(numberDialog).getByLabelText('Back number')
    await userEvent.clear(field)
    await userEvent.type(field, '1')
    await userEvent.click(within(numberDialog).getByRole('button', { name: 'Save' }))
    expect(await within(numberDialog).findByText(/Back number 1 is already taken/)).toBeInTheDocument()

    // With no competition chosen, the panel still offers it and the dialog asks which one
    await userEvent.keyboard('{Escape}')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await userEvent.selectOptions(screen.getByLabelText('Competition'), 'all')
    await userEvent.click((await screen.findAllByText('Zed Testerson'))[0]!)
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Zed Testerson' })).getByRole('button', { name: 'Set back number' }))
    expect(within(await screen.findByRole('dialog', { name: 'Back number' })).getByLabelText('Competition')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getAllByLabelText('Competition')[0]!, currentCompetitionId)

    // The same dialog opens from the # on the athlete's row
    await userEvent.keyboard('{Escape}')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await userEvent.click(screen.getAllByRole('button', { name: 'Set back number for Zed Testerson' })[0]!)
    expect(await screen.findByRole('dialog', { name: 'Back number' })).toBeInTheDocument()
  })

  it('asks if a dancer already on file is the same person, and adds nobody on "Yes"', async () => {
    const existing = competitors.find((c) => c.names.length === 1)!
    const before = competitors.length
    renderApp('/secretariat/athletes', Role.Secretariat)
    await userEvent.click(await screen.findByRole('button', { name: 'Add athlete' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add athlete' })
    await userEvent.type(within(dialog).getByLabelText('Dancer'), existing.names[0]!)
    const team = within(dialog).getByLabelText('Team')
    await userEvent.selectOptions(team, within(team).getAllByRole('option').find((o) => (o as HTMLOptionElement).value !== existing.teamId && (o as HTMLOptionElement).value !== '')!)
    await fillDetails(dialog)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add athlete' }))

    const ask = await screen.findByRole('dialog', { name: 'Is this the same person?' })
    expect(within(ask).getAllByText(existing.names[0]!).length).toBeGreaterThan(0)
    await userEvent.click(within(ask).getByRole('button', { name: 'Yes, the same' }))
    expect(await screen.findByText(`${existing.names[0]} is already on file`)).toBeInTheDocument()
    expect(competitors).toHaveLength(before)
  })

  it('imports a CSV and reports the rows it skipped', async () => {
    renderApp('/secretariat/athletes', Role.Secretariat)
    await userEvent.click(await screen.findByRole('button', { name: 'Import CSV' }))
    const dialog = await screen.findByRole('dialog', { name: 'Import competitors' })

    const file = new File(['Dancer 1,Dancer 2,Team\nCsv Person,,Naga Dance Academy\nNo Team,,Nowhere Team\n'], 'people.csv', {
      type: 'text/csv',
    })
    await userEvent.upload(within(dialog).getByLabelText('CSV file'), file)
    expect(await within(dialog).findByText('2 rows found')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import 2' }))

    expect(await within(dialog).findByText('1 imported, 1 skipped.')).toBeInTheDocument()
    expect(within(dialog).getByText(/Unknown team "Nowhere Team"/)).toBeInTheDocument()
  })
  it('asks which entry when an athlete dances in more than one', async () => {
    const [team] = await getTeams()
    const blank = { birthDate: '2015-05-05', gender: '' as const, address: 'Naga City', email: 'a@test.example', phone: '0917' }
    const details = { province: '', coachId: null, dancers: [blank, blank], memberYear: null, memberMonth: null }
    await createCompetitor('test', { names: ['Chuck Twin'], teamId: team!.id, details })
    await createCompetitor('test', { names: ['Chuck Twin', 'Dee Pair'], teamId: team!.id, details })

    renderApp('/secretariat/athletes', Role.Secretariat)
    await userEvent.type(await screen.findByLabelText('Search athletes'), 'Chuck Twin')
    await userEvent.click(await screen.findByRole('button', { name: 'Enter Chuck Twin in events' }))
    const chooser = await screen.findByRole('dialog', { name: 'Which entry?' })
    expect(within(chooser).getByRole('button', { name: /^Solo/ })).toBeInTheDocument()
    await userEvent.click(within(chooser).getByRole('button', { name: /^With Dee Pair/ }))
    expect(await screen.findByRole('dialog', { name: 'Enter Chuck Twin & Dee Pair' })).toBeInTheDocument()
  })
})

describe('the detail panel of a row', () => {
  it('opens from the side with a menu of what is known about the competitor', async () => {
    renderApp('/secretariat/athletes', Role.Secretariat)
    const first = competitors[0]!.names[0]!
    await userEvent.type(await screen.findByLabelText('Search athletes'), first)
    await userEvent.click((await screen.findAllByText(first))[0]!)

    const panel = await screen.findByRole('dialog', { name: first })
    const menu = within(panel).getByRole('navigation', { name: 'Sections' })
    expect(within(menu).getAllByRole('button').map((b) => b.textContent)).toEqual(['Details', 'Entries', 'Results', 'Rankings'])

    // The entry form is part of Details, under the columns
    expect(within(panel).getByRole('region', { name: 'Details' })).toBeInTheDocument()
    expect(within(panel).getByRole('region', { name: /^(Team|On file)$/ })).toBeInTheDocument()
    await userEvent.click(within(menu).getByRole('button', { name: 'Rankings' }))
    expect(within(menu).getByRole('button', { name: 'Rankings' })).toHaveAttribute('aria-current', 'page')
    expect(await within(panel).findByRole('region', { name: 'Rankings' })).toBeInTheDocument()
  })
})

describe('editing and removing', () => {
  afterEach(() => void vi.useRealTimers())

  it('locks what defines an event once its competition is finished, but not its fee or syllabus', async () => {
    renderApp('/secretariat', Role.Secretariat)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit E1' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit E1' })
    expect(within(dialog).getByLabelText('Event number')).toBeDisabled()
    expect(within(dialog).getByLabelText('Class')).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Samba' })).toBeDisabled()
    expect(within(dialog).getByLabelText('Syllabus')).toBeEnabled()
    expect(within(dialog).getByText(/This competition is finished/)).toBeInTheDocument()
  })

  it('adds, edits and deletes an event, and lists what goes with one that has entries', async () => {
    // The sample competition has been held by now; the clock goes back to its own day
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-10T09:00:00+08:00'), shouldAdvanceTime: true })
    renderApp('/secretariat', Role.Secretariat)
    await screen.findByRole('link', { name: 'E1' })
    await userEvent.click(await screen.findByRole('button', { name: 'Add event' }))
    let dialog = await screen.findByRole('dialog', { name: 'Add event' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add event' }))
    expect(await within(dialog).findByText('Choose at least one dance.')).toBeInTheDocument()

    expect(within(dialog).getByLabelText('Event number')).toHaveValue('55')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Samba' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add event' }))
    expect(await screen.findByText('Added E55')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Search events'), 'E55')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit E55' }))
    dialog = await screen.findByRole('dialog', { name: 'Edit E55' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Jive' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Saved E55')).toBeInTheDocument()
    expect(await screen.findByText('Latin - S J')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Delete E55' }))
    await confirmDelete(await screen.findByRole('dialog'))
    expect(await screen.findByText('Deleted E55')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('Search events'))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete E1' }))
    const impact = await screen.findByRole('dialog')
    expect(await within(impact).findByText('Will be deleted')).toBeInTheDocument()
    expect(within(impact).getByText(/^Entries/)).toBeInTheDocument()
    expect(within(impact).getByRole('button', { name: 'Delete everything' })).toBeInTheDocument()
    await userEvent.click(within(impact).getByRole('button', { name: 'Cancel' }))
  })

  it('edits and deletes an entry from the athlete panel, and lists what goes with one that has entries', async () => {
    renderApp('/secretariat/athletes', Role.Secretariat)
    await userEvent.click(await screen.findByRole('button', { name: 'Add athlete' }))
    let dialog = await screen.findByRole('dialog', { name: 'Add athlete' })
    await userEvent.type(within(dialog).getByLabelText('Dancer'), 'Edna Fixable')
    const team = within(dialog).getByLabelText('Team')
    await userEvent.selectOptions(team, within(team).getAllByRole('option')[1])
    await fillDetails(dialog)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add athlete' }))
    await screen.findByText('Added Edna Fixable')

    await userEvent.type(screen.getByLabelText('Search athletes'), 'Edna')
    await userEvent.click((await screen.findAllByText('Edna Fixable'))[0]!)
    let panel = await screen.findByRole('dialog', { name: 'Edna Fixable' })
    await userEvent.click(within(panel).getByRole('button', { name: 'Edit entry' }))
    dialog = await screen.findByRole('dialog', { name: 'Edit entry' })
    const province = within(dialog).getByLabelText('Province')
    await userEvent.clear(province)
    await userEvent.type(province, 'Albay')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Saved Edna Fixable')).toBeInTheDocument()

    panel = await screen.findByRole('dialog', { name: 'Edna Fixable' })
    await userEvent.click(within(panel).getByRole('button', { name: 'Delete entry' }))
    await confirmDelete(await screen.findByRole('dialog', { name: /^Delete/ }))
    expect(await screen.findByText('Deleted Edna Fixable')).toBeInTheDocument()

    // An entry that has entries lists what goes with it, and is not deleted until confirmed
    cleanup()
    renderApp('/secretariat/athletes', Role.Secretariat)
    const first = competitors[0]!.names[0]!
    await userEvent.type(await screen.findByLabelText('Search athletes'), first)
    await userEvent.click((await screen.findAllByText(first))[0]!)
    const withEntries = await screen.findByRole('dialog', { name: first })
    await userEvent.click(within(withEntries).getAllByRole('button', { name: 'Delete entry' })[0]!)
    const entriesDialog = await screen.findByRole('dialog', { name: /^Delete/ })
    expect(await within(entriesDialog).findByText('Entries')).toBeInTheDocument()
    await userEvent.click(within(entriesDialog).getByRole('button', { name: 'Cancel' }))
  })

  it('opens a read-only modal with every column when a row is clicked', async () => {
    renderApp('/secretariat/athletes', Role.Secretariat)
    await screen.findByRole('columnheader', { name: 'Team' })
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent(/\d/))
    await userEvent.click(bodyRows()[0].querySelectorAll('td')[0])
    const dialog = await screen.findByRole('dialog')
    for (const label of ['Team', 'Entries']) {
      expect(within(dialog).getAllByText(label).length).toBeGreaterThan(0)
    }
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('edits a late entry to unpaid, then removes it', async () => {
    renderApp('/secretariat/late-entries', Role.Secretariat)
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent(/₱/))
    const before = bodyRows().length
    const edit = (await screen.findAllByRole('button', { name: /^Edit late entry for / }))[0]
    const who = edit.getAttribute('aria-label')!.replace('Edit late entry for ', '')

    await userEvent.click(edit)
    const dialog = await screen.findByRole('dialog', { name: 'Edit late entry' })
    expect(within(dialog).getByText(who)).toBeInTheDocument()
    await userEvent.selectOptions(within(dialog).getByLabelText('Payment'), 'later')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText(`Late entry saved for ${who}`)).toBeInTheDocument()

    await userEvent.click(await screen.findByRole('button', { name: `Remove late entry for ${who}` }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText(`Removed late entry for ${who}`)).toBeInTheDocument()
    await waitFor(() => expect(bodyRows().length).toBe(before - 1))
  })
})

describe('late entries', () => {
  it('shows the sample late entries with their payment status', async () => {
    renderApp('/secretariat/late-entries', Role.Secretariat)
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent(/₱/))
    expect(screen.getAllByText('Paid at venue').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Unpaid').length).toBeGreaterThan(0)
  })

  it('adds a late entry paid in cash and lists it', async () => {
    renderApp('/secretariat/late-entries', Role.Secretariat)
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent(/₱/))
    const before = bodyRows().length
    await userEvent.click(await screen.findByRole('button', { name: 'Add late entry' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add late entry' })

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add entry' }))
    expect(await within(dialog).findByText('Choose the event.')).toBeInTheDocument()

    const event = within(dialog).getByLabelText('Event')
    await waitFor(() => expect(within(event).getAllByRole('option').length).toBeGreaterThan(1))
    await userEvent.selectOptions(event, within(event).getAllByRole('option')[1])
    await userEvent.type(within(dialog).getByLabelText('Competitor'), 'a')
    const results = await within(dialog).findByRole('list', { name: 'Matching competitors' })
    await userEvent.click(within(results).getAllByRole('button')[0])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add entry' }))

    expect(await screen.findByText(/^Late entry added for /)).toBeInTheDocument()
    await waitFor(() => expect(bodyRows().length).toBe(before + 1))
  })

  it('records a cash payment for a team that has not paid', async () => {
    renderApp('/secretariat/late-entries', Role.Secretariat)
    await userEvent.click(await screen.findByRole('tab', { name: 'Cash payments' }))
    const buttons = await screen.findAllByRole('button', { name: /^Mark .* paid at venue$/ })
    const team = buttons[0].getAttribute('aria-label')!.replace(/^Mark | paid at venue$/g, '')

    await userEvent.click(buttons[0])
    const dialog = await screen.findByRole('dialog', { name: /^Confirm / })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm payment' }))
    expect(await screen.findByText(`${team} marked as paid at the venue`)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: `Mark ${team} paid at venue` })).not.toBeInTheDocument())
  })
})

describe('schedule', () => {
  it('moves an event with the keyboard, drags it back, and opens its rounds', async () => {
    renderApp('/secretariat/schedule', Role.Secretariat)
    const grip = await screen.findByRole('button', { name: /^Drag E1 to move it/ })
    expect(within(bodyRows()[0]).getByText('E1')).toBeInTheDocument()

    grip.focus()
    await userEvent.keyboard('{ArrowDown}')
    await waitFor(() => expect(within(bodyRows()[1]).getByText('E1')).toBeInTheDocument())
    expect(within(bodyRows()[0]).getByText('E2')).toBeInTheDocument()

    // A press on the handle, a move over the first row and a release drops it there (a finger does the same)
    const handle = screen.getByRole('button', { name: /^Drag E1 to move it/ })
    document.elementFromPoint = () => bodyRows()[0]!
    fireEvent.pointerDown(handle, { pointerId: 1 })
    fireEvent.pointerMove(handle, { pointerId: 1 })
    fireEvent.pointerUp(handle, { pointerId: 1 })
    await waitFor(() => expect(within(bodyRows()[0]).getByText('E1')).toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: 'Move E1 to a position' }))
    const place = await screen.findByRole('dialog', { name: 'Move E1' })
    await userEvent.clear(within(place).getByLabelText(/Position/))
    await userEvent.type(within(place).getByLabelText(/Position/), '3')
    await userEvent.click(within(place).getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(within(bodyRows()[2]).getByText('E1')).toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: 'Set the rounds of E1' }))
    expect(await screen.findByRole('dialog', { name: /^Rounds for E1/ })).toBeInTheDocument()
  })
})

describe('medal tally', () => {
  it('counts the medals to order from the entries, with a total', async () => {
    renderApp('/secretariat/medals', Role.Secretariat)
    const order = await screen.findByRole('region', { name: 'Medals to order' })
    await waitFor(() => expect(within(order).getByText('Total')).toBeInTheDocument())
    const counts = within(order)
      .getAllByRole('row')
      .slice(1)
      .map((row) => Number(within(row).getAllByRole('cell')[1]!.textContent))
    expect(counts).toHaveLength(4)
    expect(counts[3]).toBe(counts[0]! + counts[1]! + counts[2]!)
    expect(counts[0]).toBeGreaterThan(0)
  })
})

describe('program', () => {
  // On the sample competition's own day: once it has passed, the program is read only
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-10T09:00:00+08:00'), shouldAdvanceTime: true }))
  afterEach(() => void vi.useRealTimers())

  it('is read only once the competition day has passed', async () => {
    vi.setSystemTime(new Date('2026-12-10T09:00:00+08:00'))
    renderApp('/secretariat/program', Role.Secretariat)
    expect(await screen.findByText(/This competition is finished/)).toBeInTheDocument()
    for (const name of ['Generate', 'Add new events', 'Add break', 'Post', 'Unpost', 'Remove program']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
  })

  it('starts empty, generates from the events, sets the start time and adds a break', async () => {
    renderApp('/secretariat/program', Role.Secretariat)
    expect(await screen.findByText('No program yet')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Generate' }))
    await waitFor(() => expect(bodyRows()).toHaveLength(10))
    await userEvent.click(screen.getByRole('button', { name: 'Add new events' }))
    const adding = await screen.findByRole('dialog', { name: 'Add new events to the program' })
    expect(await within(adding).findByText(/Every round already has a line/)).toBeInTheDocument()
    expect(within(adding).getByRole('button', { name: 'Add' })).toBeDisabled()
    await userEvent.click(within(adding).getByRole('button', { name: 'Cancel' }))
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)

    const start = screen.getByLabelText('Starts at')
    fireEvent.change(start, { target: { value: '07:00' } })
    fireEvent.blur(start)
    await waitFor(() => expect(within(bodyRows()[0]).getByText('7:00 AM')).toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: 'Add break' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add a break' })
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Lunch')
    await userEvent.clear(within(dialog).getByLabelText('Minutes'))
    await userEvent.type(within(dialog).getByLabelText('Minutes'), '45')
    await userEvent.type(within(dialog).getByLabelText('After line'), '1')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(await screen.findByText('Added Lunch')).toBeInTheDocument()
    await waitFor(() => expect(within(bodyRows()[1]).getByText(/Lunch/)).toBeInTheDocument())

    // The sample has rounds that have run further down, so nothing above them can be moved
    expect(screen.getByRole('button', { name: /^Drag Lunch to move it/ })).toBeDisabled()
    expect(within(bodyRows()[1]).getByRole('button', { name: /^Move .* to a position$/ })).toBeDisabled()
  })

  it('refuses a break with no name and keeps the dialog open', async () => {
    renderApp('/secretariat/program', Role.Secretariat)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add break' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Add break' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add a break' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Give it a name')
  })

  it('opens a QR code that leads to the public program', async () => {
    renderApp('/secretariat/program', Role.Secretariat)
    await userEvent.click(await screen.findByRole('button', { name: 'Generate QR' }))
    const dialog = await screen.findByRole('dialog', { name: 'Program QR code' })
    expect(await within(dialog).findByRole('img', { name: /^QR code for the program of / })).toBeInTheDocument()
    expect(within(dialog).getByText(/\/competitions\/[^/]+\/program$/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Download PNG' })).toBeInTheDocument()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Print' }))
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^\/print\/program-qr\/.+/), '_blank')
    open.mockRestore()
  })

  it('rotates the adjudicators of the rounds, and sets one round by hand', async () => {
    renderApp('/secretariat/program', Role.Secretariat)
    await userEvent.click(await screen.findByRole('button', { name: 'Rotate adjudicators' }))
    const rotate = await screen.findByRole('dialog', { name: 'Rotate the adjudicators' })
    const size = within(rotate).getByLabelText('Adjudicators per round')
    await userEvent.clear(size)
    await userEvent.type(size, '3')
    await userEvent.click(within(rotate).getByRole('button', { name: 'Rotate' }))
    expect(await screen.findByText(/^Adjudicators set for \d+ rounds?$/)).toBeInTheDocument()

    const open = (await screen.findAllByRole('button', { name: /^Choose the adjudicators of / })).find((b) => !b.hasAttribute('disabled'))!
    await userEvent.click(open)
    const dialog = await screen.findByRole('dialog', { name: 'Adjudicators of this round' })
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Use the whole panel' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/^Adjudicators set for /)).toBeInTheDocument()
  })
})

describe('coaches', () => {
  it('lists the coaches and adds one', async () => {
    renderApp('/secretariat/coaches', Role.Secretariat)
    expect(await screen.findByText('Ramon Villanueva')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add coach' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add coach' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add coach' }))
    expect(await within(dialog).findByText('Enter the coach’s name.')).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Lito Santos')
    await userEvent.selectOptions(within(dialog).getByLabelText('Membership paid in'), 'January')
    await userEvent.type(within(dialog).getByLabelText('Membership year'), '2026')
    await userEvent.selectOptions(within(dialog).getByLabelText('Coaches Summit paid for'), '4th Quarter')
    await userEvent.type(within(dialog).getByLabelText('Summit year'), '2026')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add coach' }))
    expect(await screen.findByText('Added Lito Santos')).toBeInTheDocument()
    expect(await screen.findByText('Lito Santos')).toBeInTheDocument()
    expect(screen.getByText('4th Quarter 2026')).toBeInTheDocument()
    expect(screen.getAllByText('Paid').length).toBeGreaterThan(0)
  })
})

describe('registering from the entry form', () => {
  it('enters a solo dancer in an event, showing the fee and the membership', async () => {
    // A solo dancer and an event of their age group that they are not in yet
    const pick = competitors
      .filter((c) => c.names.length === 1)
      .flatMap((c) =>
        events
          .filter((e) => e.competitionId === currentCompetitionId && e.isSolo && e.ageGroup === ageGroupOf.get(c.id))
          .filter((e) => !entries.some((x) => x.eventId === e.id && x.competitorId === c.id))
          .map((e) => ({ c, e })),
      )[0]!
    const name = competitorName(pick.c.names)
    const code = `E${pick.e.number}`

    renderApp('/secretariat/athletes', Role.Secretariat)
    await userEvent.type(await screen.findByLabelText('Search athletes'), name)
    await userEvent.click(await screen.findByRole('button', { name: `Enter ${name} in events` }))
    const dialog = await screen.findByRole('dialog', { name: `Enter ${name}` })

    await userEvent.selectOptions(within(dialog).getByLabelText('Competition'), currentCompetitionId)
    const box = await waitFor(() => {
      const found = within(dialog)
        .getAllByRole('checkbox')
        .find((cb) => new RegExp(`^${code}(?!\\d)`).test(cb.closest('label')?.textContent ?? ''))
      if (!found) throw new Error('event not listed yet')
      return found
    })
    await userEvent.click(box)
    expect(await within(dialog).findByText('Total')).toBeInTheDocument()
    expect(within(dialog).getByText('Athlete membership')).toBeInTheDocument()

    await userEvent.selectOptions(within(dialog).getByLabelText('Payment'), 'cash')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enter' }))
    expect(await screen.findByText(/^Entered in 1 event, ₱/)).toBeInTheDocument()
  })

  it('asks for at least one event', async () => {
    renderApp('/secretariat/athletes', Role.Secretariat)
    await userEvent.click((await screen.findAllByRole('button', { name: /^Enter .* in events$/ }))[0]!)
    const dialog = await screen.findByRole('dialog', { name: /^Enter / })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enter' }))
    expect(await within(dialog).findByText('Choose at least one event.')).toBeInTheDocument()
  })
})

describe('a coach who has not paid', () => {
  it('offers the coach’s fees on the entry and adds them to the total', async () => {
    renderApp('/secretariat/athletes', Role.Secretariat)
    await userEvent.click(await screen.findByRole('button', { name: 'Add athlete' }))
    const adding = await screen.findByRole('dialog', { name: 'Add athlete' })
    await userEvent.type(within(adding).getByLabelText('Dancer'), 'Coached Solo')
    const team = within(adding).getByLabelText('Team')
    await userEvent.selectOptions(team, within(team).getAllByRole('option')[1])
    await userEvent.selectOptions(within(adding).getByLabelText('Coach'), 'Ramon Villanueva')
    await fillDetails(adding)
    // Junior I, which the sample competition has solo events for
    fireEvent.change(within(adding).getByLabelText('Date of birth'), { target: { value: '2013-05-05' } })
    await userEvent.click(within(adding).getByRole('button', { name: 'Add athlete' }))
    await screen.findByText('Added Coached Solo')

    await userEvent.type(screen.getByLabelText('Search athletes'), 'Coached Solo')
    await userEvent.click(await screen.findByRole('button', { name: 'Enter Coached Solo in events' }))
    const dialog = await screen.findByRole('dialog', { name: 'Enter Coached Solo' })
    await userEvent.selectOptions(within(dialog).getByLabelText('Competition'), currentCompetitionId)
    const box = await waitFor(() => {
      // Events this dancer cannot enter are greyed out
      const first = within(dialog).queryAllByRole('checkbox').find((b) => !(b as HTMLInputElement).disabled)
      if (!first) throw new Error('events not listed yet')
      return first
    })
    await userEvent.click(box)
    const membership = await within(dialog).findByRole('checkbox', { name: 'Add the coach’s membership to this payment' })
    expect(within(dialog).queryByText('Coach membership')).not.toBeInTheDocument()
    await userEvent.click(membership)
    expect(await within(dialog).findByText('Coach membership')).toBeInTheDocument()
  })
})
