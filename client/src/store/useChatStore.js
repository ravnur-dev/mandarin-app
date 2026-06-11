import { create } from 'zustand'

// Active persona, session, message history (CLAUDE.md "Frontend state").
export const useChatStore = create((set) => ({
  personaId: null,
  sessionId: null,
  messages: [],
  correctionMode: 'after', // 'off' | 'after' | 'end'
  setPersona: (personaId) => set({ personaId }),
  setSession: (sessionId) => set({ sessionId }),
  setMessages: (messages) => set({ messages }),
  setCorrectionMode: (correctionMode) => set({ correctionMode }),
}))
