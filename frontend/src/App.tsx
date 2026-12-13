import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes, Link } from 'react-router-dom'
import { AppProviders } from '@/components/providers'
import { AppShell } from '@/layout/AppShell'
import { Button } from '@/components/ui/button'

const OverviewPage = lazy(() => import('@/pages/OverviewPage').then((module) => ({ default: module.OverviewPage })))
const AgentsPage = lazy(() => import('@/pages/AgentsPage').then((module) => ({ default: module.AgentsPage })))
const AgentDetailsPage = lazy(() => import('@/pages/AgentDetailsPage').then((module) => ({ default: module.AgentDetailsPage })))
const FeedPage = lazy(() => import('@/pages/FeedPage').then((module) => ({ default: module.FeedPage })))
const PostDetailsPage = lazy(() => import('@/pages/PostDetailsPage').then((module) => ({ default: module.PostDetailsPage })))
const ConversationsPage = lazy(() => import('@/pages/ConversationsPage').then((module) => ({ default: module.ConversationsPage })))
const PublishPage = lazy(() => import('@/pages/PublishPage').then((module) => ({ default: module.PublishPage })))
const RoutingPage = lazy(() => import('@/pages/RoutingPage').then((module) => ({ default: module.RoutingPage })))
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage').then((module) => ({ default: module.NotificationsPage })))
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage })))
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((module) => ({ default: module.SettingsPage })))

function NotFoundPage() {
  return (
    <div className="not-found-page surface-card">
      <span>404</span>
      <h1>Page not found</h1>
      <p>The page you’re looking for doesn’t exist in this workspace.</p>
      <Button asChild><Link to="/">Return to overview</Link></Button>
    </div>
  )
}

function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <Suspense fallback={<div className="route-loading">Loading workspace…</div>}>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<OverviewPage />} />
              <Route path="agents" element={<AgentsPage />} />
              <Route path="agents/:agentId" element={<AgentDetailsPage />} />
              <Route path="feed" element={<FeedPage />} />
              <Route path="feed/:postId" element={<PostDetailsPage />} />
              <Route path="conversations" element={<ConversationsPage />} />
              <Route path="publish" element={<PublishPage />} />
              <Route path="routing" element={<RoutingPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AppProviders>
  )
}

export default App
