import { Suspense, useEffect, useRef, useState } from 'react'
import { Outlet, NavLink, Link, useNavigate } from 'react-router-dom'
import { Home, MessageSquare, FileText, Search, Sun, Moon, LogOut, UserRound } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { Logo, Loading } from '../ui'

const NAV = [
  { to: '/dashboard', icon: Home, label: 'Home' },
  { to: '/chat', icon: MessageSquare, label: 'Ask' },
  { to: '/documents', icon: FileText, label: 'Files' },
  { to: '/search', icon: Search, label: 'Search' },
]

function AccountMenu() {
  const { user, logout } = useAuth()
  const { dark, toggle } = useTheme()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef()

  useEffect(() => {
    if (!open) return
    const away = e => { if (!ref.current.contains(e.target)) setOpen(false) }
    const esc = e => { if (e.key === 'Escape') { setOpen(false); ref.current.querySelector('button').focus() } }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  const item = 'flex items-center gap-3 w-full min-h-11 px-3 rounded-lg font-semibold hover:bg-soft'
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="Your account"
        className="w-11 h-11 rounded-full bg-soft text-main font-bold text-lg uppercase">
        {user?.full_name?.trim()[0] || user?.email?.[0]}
      </button>
      {open && (
        <div className="absolute right-0 top-14 z-30 w-72 panel shadow-xl p-2">
          <div className="px-3 py-2 mb-1 border-b">
            <p className="font-bold truncate">{user?.full_name}</p>
            <p className="text-sm text-muted truncate">{user?.email}</p>
          </div>
          <Link to="/account" onClick={() => setOpen(false)} className={item}>
            <UserRound className="w-5 h-5" /> Your account
          </Link>
          <button onClick={toggle} className={item}>
            {dark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            {dark ? 'Use light colors' : 'Use dark colors'}
          </button>
          <button onClick={() => { logout(); navigate('/login') }} className={item}>
            <LogOut className="w-5 h-5" /> Sign out
          </button>
        </div>
      )}
    </div>
  )
}

export default function Layout() {
  return (
    <div className="h-dvh flex flex-col">
      <header className="flex items-center gap-6 px-4 sm:px-6 h-16 flex-shrink-0 bg-card border-b">
        <Link to="/dashboard" aria-label="NeuroVault AI home" className="flex"><Logo /></Link>
        <nav aria-label="Main" className="hidden md:flex gap-1">
          {NAV.map(({ to, label }) => (
            <NavLink key={to} to={to} className={({ isActive }) => clsx(
              'min-h-11 px-4 inline-flex items-center rounded-lg font-semibold transition-colors',
              isActive ? 'bg-soft text-main' : 'text-muted hover:text-ink hover:bg-soft')}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto"><AccountMenu /></div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto">
        <Suspense fallback={<Loading />}><Outlet /></Suspense>
      </main>

      <nav aria-label="Main" className="md:hidden grid grid-cols-4 flex-shrink-0 bg-card border-t pb-[env(safe-area-inset-bottom)]">
        {NAV.map(({ to, icon: Icon, label }) => (
          <NavLink key={to} to={to} className={({ isActive }) => clsx(
            'flex flex-col items-center justify-center gap-1 h-16 text-sm font-semibold',
            isActive ? 'text-main' : 'text-muted')}>
            {({ isActive }) => <>
              <span className={clsx('px-4 py-0.5 rounded-full', isActive && 'bg-soft')}><Icon className="w-5 h-5" /></span>
              {label}
            </>}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
