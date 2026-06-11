import { create } from 'zustand'

// Vocabulary list, save/unsave actions (CLAUDE.md "Frontend state management").
export const useVocabStore = create((set) => ({
  items: [],
  setItems: (items) => set({ items }),
}))
