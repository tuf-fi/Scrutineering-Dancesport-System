import { Role } from '@bis/shared'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { getIncidents } from '../../mocks/api.ts'
import { useAuth } from '../../stores/auth.ts'
import { withoutAbsent } from '../print/withoutAbsent.ts'
import { IncidentsPage } from './IncidentsPage.tsx'

function show(role: Role) {
  useAuth.setState({ user: { id: 'u1', name: 'Tester', role } })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <IncidentsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('the incidents page', () => {
  it('only lets the scrutineer report a couple', async () => {
    show(Role.Chairperson)
    expect(await screen.findByText('No incidents')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Report did not dance' })).not.toBeInTheDocument()
    cleanup()
    show(Role.Admin)
    expect(await screen.findByText('No incidents')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Report did not dance' })).not.toBeInTheDocument()
  })

  it('cannot send a report before a couple is chosen and the note is written', async () => {
    show(Role.Scrutineer)
    await userEvent.click(await screen.findByRole('button', { name: 'Report did not dance' }))
    expect(await screen.findByRole('button', { name: 'Send to chairperson' })).toBeDisabled()
    expect(screen.getByLabelText('Event')).toBeInTheDocument()
    expect(screen.getByLabelText('Couple')).toBeDisabled()
    expect(await getIncidents()).toHaveLength(0)
  })
})

describe('the printed marks table', () => {
  it('leaves out a couple who did not dance and closes the places up', () => {
    const row = (competitorId: string, place: number, didNotDance?: boolean) =>
      ({ competitorId, place, didNotDance }) as Parameters<typeof withoutAbsent>[0][number]
    expect(withoutAbsent([row('a', 1), row('b', 2, true), row('c', 3)]).map((r) => [r.competitorId, r.place])).toEqual([['a', 1], ['c', 2]])
  })
})
