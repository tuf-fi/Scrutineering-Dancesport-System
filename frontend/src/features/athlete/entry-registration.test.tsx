import { Role } from '@bis/shared'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test-utils.tsx'

// jsdom cannot decode or draw pictures, so the resizing helper is faked
vi.mock('../../lib/image.ts', () => ({ screenshotImage: async () => 'data:image/jpeg;base64,/9j/', squarePhoto: async () => 'data:image/jpeg;base64,/9j/' }))

describe('entering a competition online', () => {
  // The sample competitions are all dated before today, so the clock is set to when Legazpi (13 June 2026) is still ahead
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-05-01T08:00:00+08:00'))
  })
  afterEach(() => vi.useRealTimers())

  it('opens a request in a side panel with its screenshot when the row is clicked', async () => {
    renderApp('/secretariat/entry-requests', Role.Secretariat)
    const [approve] = await screen.findAllByRole('button', { name: /^Approve the entry of/ })
    const dancer = approve!.getAttribute('aria-label')!.replace('Approve the entry of ', '')
    await userEvent.click(screen.getAllByText(dancer)[0]!)
    expect(await screen.findByText('Payment screenshot')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument()
    // The small picture opens the full one
    await userEvent.click(screen.getByRole('button', { name: 'View the payment screenshot' }))
    expect(await screen.findByAltText('Payment screenshot, full size')).toBeInTheDocument()
    // Closed again, so nothing is left locked for the next test
    await userEvent.keyboard('{Escape}')
    await userEvent.keyboard('{Escape}')
  })

  it('lets a team send an entry with a screenshot, and the secretariat approves it', async () => {
    renderApp('/team/register', Role.Team, { id: 'member-sample-team' })
    const events = await screen.findByRole('list', { name: 'Events' })
    const first = (await within(events).findAllByRole('checkbox')).find((box) => !(box as HTMLInputElement).disabled)
    await userEvent.click(first!)

    // The fee shows before anything is sent
    expect((await screen.findAllByText(/₱/)).length).toBeGreaterThan(0)

    expect(screen.queryByLabelText('Reference number')).not.toBeInTheDocument()
    await userEvent.upload(screen.getByLabelText('Payment screenshot'), new File(['x'], 'pay.png', { type: 'image/png' }))
    await userEvent.click(screen.getByRole('button', { name: 'Send to the secretariat' }))
    // A dialog shows the details before anything is sent
    const check = await screen.findByRole('dialog', { name: 'Send this entry?' })
    expect(within(check).getByText('Competition')).toBeInTheDocument()
    await userEvent.click(within(check).getByRole('button', { name: 'Confirm and send' }))
    expect(await screen.findByText('Sent to the secretariat')).toBeInTheDocument()

    await userEvent.click(within(screen.getByRole('navigation', { name: 'Account' })).getByRole('link', { name: 'My requests' }))
    expect((await screen.findAllByText('Waiting')).length).toBeGreaterThan(1)
    cleanup()

    renderApp('/secretariat/entry-requests', Role.Secretariat)
    // The sample already has a request waiting, so approve everything that is
    for (let left = (await screen.findAllByRole('button', { name: /^Approve the entry of/ })).length; left > 0; left--) {
      await userEvent.click(screen.getAllByRole('button', { name: /^Approve the entry of/ })[0]!)
      // A dialog shows the details before anything is entered
      const confirm = await screen.findByRole('dialog', { name: 'Approve this entry?' })
      expect(within(confirm).getByText('Competition')).toBeInTheDocument()
      await userEvent.click(within(confirm).getByRole('button', { name: 'Approve' }))
      await waitFor(() => expect(screen.queryAllByRole('button', { name: /^Approve the entry of/ })).toHaveLength(left - 1))
    }
    expect(await screen.findByText('Nothing waiting')).toBeInTheDocument()
    cleanup()

    // The team hears about it, and it shows as approved
    renderApp('/team/requests', Role.Team, { id: 'member-sample-team' })
    expect((await screen.findAllByText('Approved')).length).toBeGreaterThan(1)
  })

  it('shows the team its own screenshot when a request is opened in My requests', async () => {
    renderApp('/team/requests', Role.Team, { id: 'member-sample-team' })
    // The table fills in once the requests arrive
    const [row] = await screen.findAllByRole('row', { name: /Waiting|Approved|Not approved/ })
    await userEvent.click(row!)
    expect(await screen.findByText('Payment screenshot')).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: /^Payment screenshot for/ })).toBeInTheDocument()
  })

  it('refuses to send without a screenshot', async () => {
    renderApp('/team/register', Role.Team, { id: 'member-sample-team' })
    const events = await screen.findByRole('list', { name: 'Events' })
    const boxes = (await within(events).findAllByRole('checkbox')).filter((box) => !(box as HTMLInputElement).disabled)
    await userEvent.click(boxes[1] ?? boxes[0]!)
    await userEvent.click(screen.getByRole('button', { name: 'Send to the secretariat' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Send a screenshot of your payment.'))
  })

  it('greys out an event the dancer is already entered in, with a note', async () => {
    renderApp('/team/register', Role.Team, { id: 'member-sample-team' })
    const events = await screen.findByRole('list', { name: 'Events' })
    await within(events).findAllByRole('listitem')
    // Greyed events are listed after the ones that can be entered, so walk the pages until one shows
    const shown = () => within(screen.getByRole('list', { name: 'Events' })).getAllByRole('listitem').filter((row) => within(row).queryByText(/Already entered/))
    let next = screen.queryByRole('button', { name: 'Next page' }) as HTMLButtonElement | null
    while (shown().length === 0 && next && !next.disabled) {
      await userEvent.click(next)
      next = screen.queryByRole('button', { name: 'Next page' }) as HTMLButtonElement | null
    }
    const entered = shown()
    expect(entered.length).toBeGreaterThan(0)
    for (const row of entered) expect(within(row).getByRole('checkbox')).toBeDisabled()
  })

  it('says so when the account is not linked yet', async () => {
    const router = renderApp('/coach/register', Role.Coach, { id: 'member-sample-coach' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('does not let an athlete enter events: only the team does', async () => {
    renderApp('/athlete', Role.Athlete, { id: 'athlete-sample', name: 'Ana Cruz' })
    const nav = await screen.findByRole('navigation', { name: 'Account' })
    expect(within(nav).queryByRole('link', { name: 'Enter events' })).not.toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'My requests' })).not.toBeInTheDocument()
  })

})
