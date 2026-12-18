import { Role, type SessionUser } from '@bis/shared'
import { create } from 'zustand'

interface AuthStore {
  user: SessionUser | null
  // The developer account only: the staff role whose screens it is looking at, or null for all of them
  imitating: Role | null
  signIn: (user: SessionUser) => void
  signOut: () => void
  imitate: (role: Role | null) => void
}

const KEY = 'bis-imitating'
const kept = () => {
  try {
    return sessionStorage.getItem(KEY) as Role | null
  } catch {
    return null
  }
}
const keep = (role: Role | null) => {
  try {
    if (role) sessionStorage.setItem(KEY, role)
    else sessionStorage.removeItem(KEY)
  } catch {
    // Private mode: it just is not remembered across a reload
  }
}

// Who is signed in on this device. The session itself is an httpOnly cookie the browser keeps; this only
// mirrors it for the screens, and is filled again from the server when the page loads (app/session.ts).
// While the developer account imitates a role, its role here is that role, so every screen and menu behaves as that role would.
export const useAuth = create<AuthStore>()((set) => ({
  user: null,
  imitating: null,
  signIn: (user) => {
    const role = user.dev ? kept() : null
    set({ user: role ? { ...user, role } : user, imitating: role })
  },
  signOut: () => {
    keep(null)
    set({ user: null, imitating: null })
  },
  imitate: (role) =>
    set((s) => {
      if (!s.user?.dev) return s
      keep(role)
      return { user: { ...s.user, role: role ?? Role.Admin }, imitating: role }
    }),
}))
