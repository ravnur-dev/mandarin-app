import { useEffect, useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { supabase } from './lib/supabase.js'
import { useUserStore } from './store/useUserStore.js'
import BottomNav from './components/BottomNav.jsx'
import Login from './screens/Login.jsx'
import Journal from './screens/Journal.jsx'
import Stories from './screens/Stories.jsx'
import Flashcards from './screens/Flashcards.jsx'
import Chat from './screens/Chat.jsx'
import Progress from './screens/Progress.jsx'

// Mobile-first shell (CLAUDE.md rule #9, DESIGN.md). Auth-gated: show Login
// until there's a Supabase session, then the app.
export default function App() {
  const session = useUserStore((s) => s.session)
  const setSession = useUserStore((s) => s.setSession)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [setSession])

  if (!ready) {
    return <div className="flex h-full items-center justify-center text-gray-400">…</div>
  }

  if (!session) {
    return (
      <div className="mx-auto h-full max-w-md">
        <Login />
      </div>
    )
  }

  return (
    <div className="mx-auto flex h-full max-w-md flex-col">
      <main className="flex-1 overflow-y-auto px-4 pb-20 pt-4">
        <Routes>
          <Route path="/" element={<Navigate to="/journal" replace />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/stories" element={<Stories />} />
          <Route path="/flashcards" element={<Flashcards />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/progress" element={<Progress />} />
        </Routes>
      </main>
      <BottomNav />
    </div>
  )
}
