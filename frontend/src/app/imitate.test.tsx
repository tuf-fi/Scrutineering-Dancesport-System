import { Role } from '@bis/shared'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useAuth } from '../stores/auth.ts'
import { useUi } from '../stores/ui.ts'
import { renderApp } from '../test-utils.tsx'

// jsdom has no layout, so pretend the screen is laptop width
beforeEach(() => {
  useUi.setState({ sidebarCollapsed: false })
  window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})

afterEach(() => {
  // @ts-expect-error restoring the jsdom default, which has no matchMedia
  delete window.matchMedia
  cleanup()
  useAuth.getState().signOut()
})

describe('dev account imitating a role', () => {
  it('shows only that role\u2019s menu, says so under Dev, and goes back to every screen', async () => {
    const router = renderApp('/admin/competitions', Role.Admin, { id: 'dev', name: 'Dev', dev: true })
    const pick = await screen.findByLabelText('Imitate a role')
    expect(screen.getByRole('link', { name: 'Staff accounts' })).toBeInTheDocument()

    await userEvent.selectOptions(pick, Role.Secretariat)
    expect(await screen.findByText('Imitating Secretariat')).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.pathname).toBe('/secretariat'))
    expect(screen.queryByRole('link', { name: 'Staff accounts' })).not.toBeInTheDocument()

    // A screen of another role is out of reach while imitating
    await router.navigate('/admin/payments')
    await waitFor(() => expect(router.state.location.pathname).toBe('/secretariat'))

    await userEvent.selectOptions(await screen.findByLabelText('Imitate a role'), '')
    await waitFor(() => expect(screen.getByRole('link', { name: 'Staff accounts' })).toBeInTheDocument())
    expect(screen.queryByText(/^Imitating/)).not.toBeInTheDocument()
  })

  it('is not offered to an ordinary admin', async () => {
    renderApp('/admin/competitions', Role.Admin)
    await screen.findByRole('link', { name: 'Staff accounts' })
    expect(screen.queryByLabelText('Imitate a role')).not.toBeInTheDocument()
  })
})
