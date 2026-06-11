import { NavLink } from 'react-router-dom'
import { BookText, BookOpen, Layers, MessageCircle, BarChart3 } from 'lucide-react'

// Fixed bottom nav with the five tabs (PRD §3, CLAUDE.md rule #9).
const TABS = [
  { to: '/journal', label: 'Journal', Icon: BookText },
  { to: '/stories', label: 'Stories', Icon: BookOpen },
  { to: '/flashcards', label: 'Flashcards', Icon: Layers },
  { to: '/chat', label: 'Chat', Icon: MessageCircle },
  { to: '/progress', label: 'Progress', Icon: BarChart3 },
]

export default function BottomNav() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-md justify-around border-t border-gray-200 bg-white/95 backdrop-blur dark:border-gray-800 dark:bg-gray-950/95">
      {TABS.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `flex flex-1 flex-col items-center gap-0.5 py-2 text-xs ${
              isActive
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-gray-500 dark:text-gray-400'
            }`
          }
        >
          <Icon size={20} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
