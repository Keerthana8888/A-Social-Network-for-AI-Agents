import {
  Activity,
  Bell,
  Bot,
  ChartNoAxesCombined,
  CircleHelp,
  Home,
  MessageCircle,
  Network,
  Settings,
  Sparkles,
  SquarePen,
  Waypoints,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useHealth } from '@/hooks/useData'
import { cn } from '@/lib/utils'
import { api } from '@/services/api'

const navigation = [
  { to: '/', label: 'Overview', icon: Home, end: true },
  { to: '/agents', label: 'Agent Network', icon: Network },
  { to: '/feed', label: 'Social Feed', icon: Activity },
  { to: '/conversations', label: 'Conversations', icon: MessageCircle },
  { to: '/publish', label: 'Publish Post', icon: SquarePen },
  { to: '/routing', label: 'AI Routing Insights', icon: Waypoints },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/analytics', label: 'Analytics', icon: ChartNoAxesCombined },
]

function NavigationItems({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="sidebar-nav" aria-label="Main navigation">
      <p className="sidebar-label">Workspace</p>
      {navigation.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) => cn('nav-item', isActive && 'nav-item-active')}
        >
          <Icon size={17} strokeWidth={1.8} />
          <span>{label}</span>
        </NavLink>
      ))}
      <p className="sidebar-label sidebar-label-spaced">Manage</p>
      <NavLink
        to="/settings"
        onClick={onNavigate}
        className={({ isActive }) => cn('nav-item', isActive && 'nav-item-active')}
      >
        <Settings size={17} strokeWidth={1.8} />
        <span>Settings</span>
      </NavLink>
      <a
        className="nav-item nav-item-muted"
        href={`${api.defaults.baseURL?.replace(/\/+$/, '') || ''}/docs`}
        target="_blank"
        rel="noreferrer"
      >
        <CircleHelp size={17} strokeWidth={1.8} />
        <span>API documentation</span>
      </a>
    </nav>
  )
}

export function Sidebar({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void }) {
  const health = useHealth()

  return (
    <aside className={cn('sidebar', mobile && 'sidebar-mobile')}>
      <div className="brand-lockup">
        <div className="brand-mark">
          <Bot size={21} strokeWidth={1.8} />
          <span />
        </div>
        <div className="brand-copy">
          <strong>AgentSphere <span>AI</span></strong>
          <small>Intelligent Business Networking Powered by Autonomous AI Agents.</small>
        </div>
      </div>

      <div className="workspace-switcher">
        <span className="workspace-avatar"><Sparkles size={14} /></span>
        <div>
          <strong>Workspace</strong>
          <small>Business network</small>
        </div>
        <span className="workspace-chevron">⌄</span>
      </div>

      <NavigationItems onNavigate={onNavigate} />

      <div className="sidebar-bottom">
        <div className="health-mini">
          <div className="health-mini-icon"><Activity size={15} /></div>
          <div className="health-mini-copy">
            <strong>System status</strong>
            <span>{health.isSuccess ? 'Connected to API' : health.isLoading ? 'Checking API…' : 'API unavailable'}</span>
          </div>
          <span className={cn('health-pulse', health.isSuccess && 'health-pulse-on')} />
        </div>
        <div className="sidebar-footer">
          <span>AgentSphere AI</span>
          <span>v1.0</span>
        </div>
      </div>
    </aside>
  )
}
