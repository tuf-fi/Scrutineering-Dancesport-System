import { Role } from '@bis/shared'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { downloadPdf } from '../../lib/pdf.ts'
import { getMyMemberCard, saveMyPhoto, setMembershipPaid } from '../../mocks/api.ts'
import { renderApp } from '../../test-utils.tsx'

vi.mock('../../lib/pdf.ts', () => ({ downloadPdf: vi.fn(async () => {}) }))
const PHOTO = 'data:image/png;base64,iVBORw0KGgo='
const ana = { id: 'athlete-sample', name: 'Ana Cruz' }

describe('ID cards', () => {
  it('tells an unpaid athlete how to get a card', async () => {
    renderApp('/athlete/id-card', Role.Athlete, ana)
    expect(await screen.findByText(/once your first membership payment is confirmed/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pay your membership' })).toHaveAttribute('href', '/athlete/membership')
    cleanup()
  })

  it('shows both sides once paid, and downloads only with a photo', async () => {
    await setMembershipPaid('staff-admin', 'Ana Cruz', true)
    renderApp('/athlete/id-card', Role.Athlete, ana)
    const front = await screen.findByRole('article', { name: 'ID card front, Ana Cruz' })
    expect(within(front).getByText('A-00001')).toBeInTheDocument()
    expect(within(front).getByText(`31 DEC ${new Date().getFullYear()}`)).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'ID card back, Ana Cruz' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add a photo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled()
    cleanup()

    await saveMyPhoto('athlete-sample', PHOTO)
    renderApp('/athlete/id-card', Role.Athlete, ana)
    await userEvent.click(await screen.findByRole('button', { name: 'Download PDF' }))
    expect(downloadPdf).toHaveBeenCalledWith(expect.any(HTMLElement), 'boss-id-A-00001', { width: 85.6, height: 54 })
    cleanup()
  })

  it('checks a card in public, with the photo only from its QR code', async () => {
    renderApp('/verify/a-00001')
    expect(await screen.findByRole('heading', { name: 'Ana Cruz' })).toBeInTheDocument()
    expect(screen.getByText('Active member')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Photo of Ana Cruz' })).not.toBeInTheDocument()
    cleanup()

    const { card } = await getMyMemberCard('athlete-sample')
    renderApp(`/verify/A-00001?c=${card!.checkCode}`)
    expect(await screen.findByRole('img', { name: 'Photo of Ana Cruz' })).toBeInTheDocument()
    cleanup()

    renderApp('/verify/A-09999')
    expect(await screen.findByText('No member has this ID')).toBeInTheDocument()
    cleanup()
  })

  it('prints a sheet of paid cards and lists the ones left out', async () => {
    renderApp('/print/member-cards/athlete', Role.Secretariat)
    expect(await screen.findByRole('article', { name: 'ID card front, Ana Cruz' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'ID card back, Ana Cruz' })).toBeInTheDocument()
    cleanup()

    renderApp('/print/member-cards/coach', Role.Secretariat)
    expect(await screen.findByText('No cards to print')).toBeInTheDocument()
    cleanup()
  })
})
