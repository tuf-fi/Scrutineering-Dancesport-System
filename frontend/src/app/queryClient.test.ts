import { onlineManager } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http.ts'
import { toast } from '../components/ui/index.ts'
import { queryClient } from './queryClient.ts'

afterEach(() => onlineManager.setOnline(true))

describe('the app\'s query settings', () => {
  it('never pause requests because the browser says it is offline', () => {
    const defaults = queryClient.getDefaultOptions()
    expect(defaults.queries?.networkMode).toBe('always')
    expect(defaults.mutations?.networkMode).toBe('always')
  })

  it('send a mutation even while the library believes the browser is offline', async () => {
    onlineManager.setOnline(false)
    let sent = false
    await queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: async () => (sent = true) })
      .execute(undefined)
    expect(sent).toBe(true)
  })

  it('tell the user when an action is refused for a missing prerequisite, and only then', async () => {
    const warn = vi.spyOn(toast, 'warning').mockImplementation(() => 1)
    const run = (error: Error, meta?: Record<string, unknown>) =>
      queryClient.getMutationCache().build(queryClient, { mutationFn: async () => { throw error }, meta }).execute(undefined).catch(() => {})
    await run(new ApiError(409, 'Choose the adjudicators for this event first.'))
    expect(warn).toHaveBeenCalledWith('Choose the adjudicators for this event first.')
    warn.mockClear()
    await run(new ApiError(400, 'Enter your name.'))
    await run(new ApiError(401, 'Wrong password.'))
    await run(new Error('Failed to fetch'))
    await run(new ApiError(409, 'Worded by the screen.'), { silent: true })
    expect(warn).not.toHaveBeenCalled()
  })
})
