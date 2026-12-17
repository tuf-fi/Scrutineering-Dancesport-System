import { Role, type Announcement, type RoundRow } from '@bis/shared'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test-utils.tsx'

// The sample day has one round with calls, so a second event is copied from it and both are put on the floor
vi.mock('../../mocks/api.ts', async (original) => {
  const real = await original<typeof import('../../mocks/api.ts')>()
  const twin = (a: Announcement): Announcement => ({ ...a, id: `twin:${a.id}`, roundId: 'twin', eventNumber: 99 })
  const calls = async () => (await real.getAnnouncements()).filter((a) => a.kind === 'call')
  return {
    ...real,
    getAnnouncements: async () => {
      const all = await real.getAnnouncements()
      const first = await calls()
      return [...first, ...first.map(twin), ...all.filter((a) => a.kind !== 'call')]
    },
    getCompetitionRounds: async (id: string) => {
      const rows = await real.getCompetitionRounds(id)
      const [call] = await calls()
      const row = { ...rows[0]!, onFloor: true } satisfies RoundRow
      return [{ ...row, roundId: call!.roundId, eventNumber: call!.eventNumber }, { ...row, roundId: 'twin', eventNumber: 99 }]
    },
  }
})

describe('events on the floor together', () => {
  it('shows both on the sheet, each keeping its own heat, and neither as up next', async () => {
    renderApp('/compere', Role.Compere, { id: 'staff-compere', name: 'Dante Ibarra' })
    const twin = await screen.findByRole('region', { name: 'E99 on the floor' })
    expect(within(screen.getByRole('complementary', { name: 'Up next event' })).getByText('None after this one')).toBeInTheDocument()

    await userEvent.click(within(twin).getByRole('button', { name: 'Heat 2' }))
    // The heat buttons show which heat each event is at
    expect(within(await screen.findByRole('region', { name: 'E99 on the floor' })).getByRole('button', { name: 'Heat 2' })).toHaveAttribute('aria-current', 'true')
    expect(within(screen.getByRole('region', { name: 'E11 on the floor' })).getByRole('button', { name: 'Heat 1' })).toHaveAttribute('aria-current', 'true')
  })
})
