import { MutationCache, QueryClient, type QueryClientConfig } from '@tanstack/react-query'
import { ApiError } from '../api/http.ts'
import { toast } from '../components/ui/index.ts'

// 'always': the library must not pause requests when the browser says it is offline. That flag is unreliable on a
// Wi-Fi network (connected, but no route to the server), and a paused request is never tried, never fails and so never
// tells the phone it is offline. The app decides for itself from what the server answers (see api/http.ts).
export const queryDefaults: QueryClientConfig['defaultOptions'] = {
  queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false, networkMode: 'always' },
  mutations: { networkMode: 'always' },
}

// An action the server refuses because something it needs is not done yet (a 409) always says what. Typing mistakes,
// wrong passwords and lost connections are not that, and stay with their forms. meta.silent is for screens that word it themselves.
export const queryClient = new QueryClient({
  defaultOptions: queryDefaults,
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      if (mutation.meta?.silent || !(error instanceof ApiError) || error.status !== 409) return
      toast.warning(error.message)
    },
  }),
})
