import axios from 'axios'
import { supabase } from './supabase.js'

// Axios instance for the REST API. A request interceptor attaches the current
// Supabase access token to every call (CLAUDE.md "Authentication").
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
})

api.interceptors.request.use(async (config) => {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (session?.access_token) {
    config.headers.Authorization = `Bearer ${session.access_token}`
  }
  return config
})
