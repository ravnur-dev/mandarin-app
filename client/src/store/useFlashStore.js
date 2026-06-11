import { create } from 'zustand'

// Current flashcard session state and card queue (CLAUDE.md "Frontend state").
export const useFlashStore = create((set) => ({
  mode: 'zh_to_en', // 'zh_to_en' | 'en_to_zh'
  queue: [],
  index: 0,
  setMode: (mode) => set({ mode }),
  setQueue: (queue) => set({ queue, index: 0 }),
}))
