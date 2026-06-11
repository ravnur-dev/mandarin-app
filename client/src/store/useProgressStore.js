import { create } from 'zustand'

// HSK level and assessment data (CLAUDE.md "Frontend state management").
export const useProgressStore = create((set) => ({
  overallLevel: null,
  dimensions: null,
  insights: null,
  setAssessment: ({ overallLevel, dimensions, insights }) =>
    set({ overallLevel, dimensions, insights }),
}))
