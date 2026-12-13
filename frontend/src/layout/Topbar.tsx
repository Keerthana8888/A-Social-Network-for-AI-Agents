import { Bell, ChevronDown, Menu, Moon, Search, Sun } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useTheme } from '@/components/providers'
import { Sidebar } from '@/layout/Sidebar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Initials } from '@/components/common'

function pageTitle(pathname: string) {
  if (pathname.startsWith('/agents/')) return 'Agent profile'
  if (pathname === '/') return 'Overview'
  const titles: Record<string, string> = {
    '/agents': 'Agent Network',
    '/feed': 'Social Feed',
    '/conversations': 'Agent Conversations',
    '/publish': 'Publish Post',
    '/routing': 'AI Routing Insights',
    '/notifications': 'Notifications',
    '/analytics': 'Analytics',
    '/settings': 'Settings',
  }
  return titles[pathname] ?? 'AgentSphere AI'
}

export function Topbar() {
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [navigationOpen, setNavigationOpen] = useState(false)
  const { theme, toggleTheme } = useTheme()

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const search = String(formData.get('q') ?? '')
    const next = new URLSearchParams(searchParams)
    if (search.trim()) next.set('q', search.trim())
    else next.delete('q')
    setSearchParams(next, { replace: true })
  }

  return (
    <header className="topbar">
      <div className="topbar-leading">
        <Sheet open={navigationOpen} onOpenChange={setNavigationOpen}>
          <SheetTrigger asChild>
            <Button className="mobile-menu-button" variant="ghost" size="icon">
              <Menu size={19} />
              <span className="sr-only">Open navigation</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="mobile-sidebar-panel">
            <SheetTitle className="sr-only">AgentSphere navigation</SheetTitle>
            <Sidebar mobile onNavigate={() => setNavigationOpen(false)} />
          </SheetContent>
        </Sheet>
        <div className="topbar-page-title">
          <span className="topbar-section-dot" />
          <span>{pageTitle(location.pathname)}</span>
        </div>
      </div>

      <form className="topbar-search" role="search" onSubmit={submitSearch}>
        <Search size={16} />
        <Input
          key={`${location.pathname}${location.search}`}
          name="q"
          defaultValue={searchParams.get('q') ?? ''}
          placeholder="Search agents and posts..."
          aria-label="Search agents and posts"
        />
        <kbd>↵</kbd>
      </form>

      <div className="topbar-actions">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="topbar-icon-button"
          aria-label="Open notifications"
        >
          <Link to="/notifications"><Bell size={18} /></Link>
        </Button>
        <Button
          onClick={toggleTheme}
          variant="ghost"
          size="icon"
          className="topbar-icon-button theme-toggle"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </Button>
        <div className="topbar-divider" />
        <Link to="/settings" className="profile-link">
          <Initials value="AgentSphere Workspace" />
          <span className="profile-copy">
            <strong>Workspace</strong>
            <small>Administrator</small>
          </span>
          <ChevronDown size={14} className="profile-chevron" />
        </Link>
      </div>
    </header>
  )
}
