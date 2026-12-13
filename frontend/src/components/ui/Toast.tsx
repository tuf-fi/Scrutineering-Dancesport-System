import { Toaster as Sonner, toast as sonner } from 'sonner'

// Errors and warnings use their message as the id, so the same message never stacks twice
export const toast = Object.assign(
  (...args: Parameters<typeof sonner>) => sonner(...args),
  sonner,
  {
    error: (message: Parameters<typeof sonner.error>[0], data?: Parameters<typeof sonner.error>[1]) => sonner.error(message, { id: String(message), ...data }),
    warning: (message: Parameters<typeof sonner.warning>[0], data?: Parameters<typeof sonner.warning>[1]) => sonner.warning(message, { id: String(message), ...data }),
  },
)

// Mount once near the app root; fire toasts with `toast` from components/ui
export function Toaster() {
  return (
    <Sonner
      position="top-center"
      gap={8}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-[min(24rem,calc(100vw-2rem))] items-center gap-3 rounded-md bg-brown-950 px-4 py-3 text-small font-medium text-white shadow-overlay',
          success: 'bg-success!',
          error: 'bg-danger!',
          warning: 'bg-warning!',
          title: 'text-small font-medium',
          description: 'text-small opacity-80',
        },
      }}
    />
  )
}
