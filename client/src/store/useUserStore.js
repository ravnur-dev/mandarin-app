import { create } from 'zustand'

// Auth state and user profile (CLAUDE.md "Frontend state management").
export const useUserStore = create((set) => ({
  session: null,
  profile: null,
  setSession: (session) => set({ session }),
  setProfile: (profile) => set({ profile }),
  clear: () => set({ session: null, profile: null }),
}))
