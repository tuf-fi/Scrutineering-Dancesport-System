import { Role } from '@bis/shared'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test-utils.tsx'

// The sample round state is shared across tests in this file, so they run in order as one session:
// the live round starts with three of seven adjudicators in and finishes during the live board test
const scrutineer = { id: 'staff-scrutineer', name: 'Teresita Quimpo' }
const chairperson = { id: 'staff-chairperson', name: 'Gregorio Almazan' }
const admin = { id: 'staff-admin', name: 'Amelia Rosales' }
const bodyRows = () => screen.getAllByRole('row').slice(1)

describe('rounds dashboard', () => {
  it('shows the round on the floor and every round, and opens a round read-only', async () => {
    renderApp('/scrutineer', Role.Scrutineer, scrutineer)
    const floor = await screen.findByRole('region', { name: /^On the floor/ })
    expect(within(floor).getByText('Marking')).toBeInTheDocument()
    expect(within(floor).getByText('Round 2')).toBeInTheDocument()
    expect(await within(floor).findByText(/of 7/)).toBeInTheDocument()

    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent(/\d/))
    expect(bodyRows()).toHaveLength(10)
    await userEvent.click(bodyRows()[0].querySelectorAll('td')[1])
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Status')).toBeInTheDocument()
  })
})

describe('heats', () => {
  it('gives the admin the same controls as the scrutineer', async () => {
    renderApp('/scrutineer/heats', Role.Admin, admin)
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent(/\d/))
    expect(screen.getByRole('button', { name: 'Split evenly' })).toBeEnabled()
  })

  it('splits a round evenly into heats and saves them, and keeps the chairperson out', async () => {
    renderApp('/scrutineer/heats', Role.Scrutineer, scrutineer)
    await waitFor(() => expect(bodyRows()[0]).toHaveTextContent(/\d/))
    const size = screen.getByLabelText('Per heat')
    await userEvent.clear(size)
    await userEvent.type(size, '8')
    await userEvent.click(screen.getByRole('button', { name: 'Split evenly' }))
    expect(screen.getByRole('status')).toHaveTextContent('3 heats')
    await userEvent.click(screen.getByRole('button', { name: 'Save heats' }))
    // The round is being marked, so saving asks first
    const confirm = await screen.findByRole('dialog', { name: 'Change heats during the round?' })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Save heats' }))
    expect(await screen.findByText('Heats saved')).toBeInTheDocument()

    cleanup()
    renderApp('/scrutineer/heats', Role.Chairperson, chairperson)
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Heats' })).not.toBeInTheDocument())
    expect(screen.queryByLabelText('Per heat')).not.toBeInTheDocument()
  })
})

describe('recall', () => {
  it('recalls everyone level with the cutoff, so there is no tie to decide', async () => {
    renderApp('/scrutineer/recall', Role.Scrutineer, scrutineer)
    expect((await screen.findAllByText('Recalled')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('region', { name: 'Tie at the cutoff' })).not.toBeInTheDocument()
    expect(screen.queryByText('Tied')).not.toBeInTheDocument()
  })
})

describe('live board', () => {
  it('shows every adjudicator and counts submissions up to all in', async () => {
    renderApp('/scrutineer/live', Role.Scrutineer, scrutineer)
    for (const letter of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) {
      expect(await screen.findByText(letter)).toBeInTheDocument()
    }
    expect(screen.queryByText('H')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/of 7 adjudicators have submitted/)
    expect(await screen.findByRole('link', { name: /Review the recall/ }, { timeout: 13_000 })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('7 of 7')
  }, 20_000)
})

describe('chairperson live board', () => {
  it('shows a board for each event on the floor with the ongoing and up next events on top, not on the scrutineer’s', async () => {
    renderApp('/scrutineer/live', Role.Chairperson, chairperson)
    expect((await screen.findAllByRole('region', { name: /^On the floor: E\d+/ })).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('Ongoing')).length).toBeGreaterThan(0)
    expect(screen.getByRole('region', { name: 'Up next' })).toBeInTheDocument()

    cleanup()
    renderApp('/scrutineer/live', Role.Scrutineer, scrutineer)
    await screen.findByText('A')
    expect(screen.queryByRole('region', { name: 'Up next' })).not.toBeInTheDocument()
  })
})

describe('results', () => {
  it('offers the printed summary for a round that has started, and disables it for one that has not', async () => {
    renderApp('/scrutineer/results', Role.Scrutineer, scrutineer)
    const link = await screen.findByRole('link', { name: 'Print summary' })
    expect(link).toHaveAttribute('href', expect.stringContaining('/print/recall/'))

    const select = screen.getByLabelText('Event')
    const pending = within(select).getAllByRole('option').find((o) => /E13/.test(o.textContent ?? '') && /Round 1/.test(o.textContent ?? ''))
    expect(pending).toBeDefined()
    await userEvent.selectOptions(select, pending!)
    expect(await screen.findByRole('button', { name: 'Print summary' })).toBeDisabled()
  })

  it('shows each adjudicator’s marks; the scrutineer sends the round over and cannot approve it', async () => {
    renderApp('/scrutineer/results', Role.Scrutineer, scrutineer)
    expect(await screen.findByRole('columnheader', { name: 'A' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'G' })).toBeInTheDocument()
    await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: 'Approve results' })).not.toBeInTheDocument()

    await userEvent.click(await screen.findByRole('button', { name: 'Send to chairperson' }))
    const dialog = await screen.findByRole('dialog', { name: 'Send to the chairperson?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Sent to the chairperson')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Sent to chairperson' })).toBeDisabled()
  })

  it('lets only the chairperson take a couple out of the recall, with a reason', async () => {
    renderApp('/scrutineer/recall', Role.Scrutineer, scrutineer)
    await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: 'Take out' })).not.toBeInTheDocument()
    cleanup()

    renderApp('/scrutineer/recall', Role.Chairperson, chairperson)
    await userEvent.click((await screen.findAllByRole('button', { name: 'Take out' }))[0]!)
    const dialog = await screen.findByRole('dialog', { name: 'Take out of the recall?' })
    expect(within(dialog).getByRole('button', { name: 'Take out' })).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Two votes only')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Take out' }))
    expect(await screen.findByText('Taken out of the recall')).toBeInTheDocument()
    expect(await screen.findByText(/Taken out by .*: Two votes only/)).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(screen.queryByText(/Two votes only/)).not.toBeInTheDocument())
  })

  it('lets only the chairperson excuse a number, with a reason, and revoke it', async () => {
    renderApp('/scrutineer/recall', Role.Scrutineer, scrutineer)
    await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: 'Excuse a number' })).not.toBeInTheDocument()
    cleanup()

    renderApp('/scrutineer/recall', Role.Chairperson, chairperson)
    await userEvent.click(await screen.findByRole('button', { name: 'Excuse a number' }))
    const dialog = await screen.findByRole('dialog', { name: 'Excuse a number?' })
    const choose = within(dialog).getByLabelText('Number')
    await waitFor(() => expect(within(choose).getAllByRole('option').length).toBeGreaterThan(1))
    await userEvent.selectOptions(choose, within(choose).getAllByRole('option')[1]!)
    expect(within(dialog).getByRole('button', { name: 'Excuse' })).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Could not come')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Excuse' }))
    expect(await screen.findByText('Number excused')).toBeInTheDocument()
    const panel = await screen.findByRole('region', { name: 'Excused numbers' })
    await userEvent.click(await within(panel).findByRole('button', { name: /^Show excused/ }))
    const list = await screen.findByRole('dialog', { name: 'Excused numbers' })
    expect(within(list).getByText(/Could not come/)).toBeInTheDocument()

    await userEvent.click(within(list).getByRole('button', { name: /^Revoke the excuse/ }))
    expect(await screen.findByText('Excuse revoked, the number is back')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(/Could not come/)).not.toBeInTheDocument())
  })

  it('lets the chairperson approve the round after confirming, with no way to publish', async () => {
    renderApp('/scrutineer/results', Role.Chairperson, chairperson)
    expect(await screen.findByText('The scrutineer has sent this round for your approval.')).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Approve results' }))
    const dialog = await screen.findByRole('dialog', { name: 'Approve these results?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
    expect(await screen.findByText('Results approved')).toBeInTheDocument()

    expect(await screen.findByText('Approved. Only the admin can publish it.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Publish results' })).not.toBeInTheDocument()
  })

  it('lets the admin publish an approved round after confirming', async () => {
    // The round approved in the test above
    renderApp('/admin/results', Role.Admin, admin)
    expect(screen.queryByRole('button', { name: 'Approve results' })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Publish results' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publish these results?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await screen.findByText('Results published')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Publish results' })).not.toBeInTheDocument())
  })

  it('lets the results be filtered by competition, with one Event list', async () => {
    renderApp('/admin/results', Role.Admin, admin)
    const competition = await screen.findByLabelText('Competition')
    await waitFor(() =>
      expect(within(competition).queryAllByRole('option').map((o) => o.textContent)).toEqual(
        expect.arrayContaining(['Sorsogon Dancesport Open 2026', 'Legazpi Dancesport Cup 2026', 'Naga Dancesport Invitational 2025']),
      ),
    )
    const event = await screen.findByLabelText('Event')
    await waitFor(() => expect(within(event).getAllByRole('option').length).toBeGreaterThan(1))
    expect(screen.queryByLabelText('Round')).not.toBeInTheDocument()
    // Another competition is shown, and the filters stay even when it has no rounds
    await userEvent.selectOptions(competition, 'Naga Dancesport Invitational 2025')
    expect(await screen.findByLabelText('Competition')).toHaveValue(within(competition).getByRole('option', { name: 'Naga Dancesport Invitational 2025' }).getAttribute('value'))
    expect(await screen.findByRole('heading', { name: 'Results' })).toBeInTheDocument()
    expect(screen.getByText("Each adjudicator's marks and how the round works out.")).toBeInTheDocument()
  })

  it('shows a final as a placings matrix with majority columns and no buttons for the chairperson', async () => {
    renderApp('/scrutineer/results', Role.Chairperson, chairperson)
    const select = await screen.findByLabelText('Event')
    await waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1))
    const final = within(select).getAllByRole('option').find((o) => /Final/.test(o.textContent ?? '') && /E12/.test(o.textContent ?? ''))!
    await userEvent.selectOptions(select, final)
    expect(await screen.findByRole('columnheader', { name: '1–6' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Total' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /results$/ })).not.toBeInTheDocument()
  })
})
