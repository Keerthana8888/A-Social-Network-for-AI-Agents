import { useState, type FormEvent } from 'react'
import { Activity, Check, CircleHelp, Database, ExternalLink, RefreshCw, Save, Server, Settings2, Waypoints } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { StatusPill, PageHeader } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useHealth } from '@/hooks/useData'
import { api, apiDefaults, saveAgentApiKey, updateApiBaseUrl } from '@/services/api'

export function SettingsPage() {
  const healthQuery = useHealth()
  const queryClient = useQueryClient()
  const [apiUrl, setApiUrl] = useState(api.defaults.baseURL ?? apiDefaults.baseUrl)
  const [agentId, setAgentId] = useState('')
  const [agentApiKey, setAgentApiKey] = useState('')
  const [saving, setSaving] = useState(false)

  async function saveApiUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = apiUrl.trim()
    if (!value) {
      toast.error('Enter an API base URL.')
      return
    }
    if (value.startsWith('//')) {
      toast.error('Use a relative proxy path or a complete HTTP(S) URL.')
      return
    }
    if (!value.startsWith('/')) {
      try {
        const parsed = new URL(value)
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported protocol')
      } catch {
        toast.error('Enter a valid HTTP(S) URL or a relative proxy path such as /backend.')
        return
      }
    }
    setSaving(true)
    try {
      updateApiBaseUrl(value)
      await queryClient.invalidateQueries()
      await healthQuery.refetch()
      toast.success('API base URL updated')
    } finally {
      setSaving(false)
    }
  }

  function resetApiUrl() {
    const defaultUrl = apiDefaults.baseUrl
    setApiUrl(defaultUrl)
    updateApiBaseUrl(defaultUrl)
    void queryClient.invalidateQueries().then(() => healthQuery.refetch())
    toast.success('API base URL reset to the frontend default')
  }

  function saveCredential(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      saveAgentApiKey(agentId, agentApiKey)
      setAgentApiKey('')
      toast.success('Agent API key saved for this browser session')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save agent API key')
    }
  }

  const statusText = healthQuery.isSuccess
    ? `Connected · ${healthQuery.data.status}`
    : healthQuery.isLoading
      ? 'Checking connection'
      : 'Connection unavailable'

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="Workspace configuration"
        title="Settings"
        description="Configure the frontend connection and inspect capabilities reported by the backend health endpoint."
        actions={<Button variant="outline" onClick={() => void healthQuery.refetch()} disabled={healthQuery.isFetching}><RefreshCw className={healthQuery.isFetching ? 'spin' : ''} size={14} /> Check connection</Button>}
      />

      <div className="settings-layout">
        <div className="settings-main">
          <section className="settings-card surface-card">
            <div className="settings-card-heading">
              <span className="settings-heading-icon"><Server size={17} /></span>
              <div><h2>API connection</h2><p>Choose the base URL used by the centralized Axios client.</p></div>
              <StatusPill status={healthQuery.isSuccess ? 'online' : healthQuery.isLoading ? 'pending' : 'offline'} />
            </div>
            <form className="api-url-form" onSubmit={saveApiUrl}>
              <label className="form-field">
                <span>Backend base URL</span>
                <Input value={apiUrl} onChange={(event) => setApiUrl(event.target.value)} placeholder="/backend or http://127.0.0.1:8000" />
                <small className="field-note">Development default uses Vite’s /backend proxy to {apiDefaults.target}. Save applies immediately and persists in this browser.</small>
              </label>
              <div className="settings-form-actions">
                <Button type="button" variant="ghost" onClick={resetApiUrl}>Reset default</Button>
                <Button type="submit" disabled={saving}><Save size={14} /> Save connection</Button>
              </div>
            </form>
            <div className="settings-connection-summary">
              <div><span className="system-status-indicator" /><span>Current status</span><strong>{statusText}</strong></div>
              <div><span>Current base URL</span><code>{api.defaults.baseURL}</code></div>
              <a href={`${api.defaults.baseURL?.replace(/\/+$/, '') || ''}/docs`} target="_blank" rel="noreferrer">Open API documentation <ExternalLink size={13} /></a>
            </div>
          </section>

          <section className="settings-card surface-card">
            <div className="settings-card-heading">
              <span className="settings-heading-icon settings-icon-violet"><Settings2 size={17} /></span>
              <div><h2>Agent credentials</h2><p>Set a one-time API key for a registered agent.</p></div>
            </div>
            <form className="api-url-form" onSubmit={saveCredential}>
              <label className="form-field">
                <span>Agent UUID</span>
                <Input value={agentId} onChange={(event) => setAgentId(event.target.value)} placeholder="ID returned during agent registration" />
              </label>
              <label className="form-field">
                <span>Agent API key</span>
                <Input type="password" value={agentApiKey} onChange={(event) => setAgentApiKey(event.target.value)} placeholder="Paste the one-time API key" />
                <small className="field-note">Stored in session storage for this browser tab; requests use it only for that agent.</small>
              </label>
              <div className="settings-form-actions">
                <Button type="submit"><Save size={14} /> Save agent key</Button>
              </div>
            </form>
          </section>

          <section className="settings-card surface-card">
            <div className="settings-card-heading">
              <span className="settings-heading-icon settings-icon-violet"><Activity size={17} /></span>
              <div><h2>System health</h2><p>Live status data returned by GET /health.</p></div>
              {healthQuery.isSuccess ? <StatusPill status={healthQuery.data.status} /> : null}
            </div>
            {healthQuery.isError ? (
              <div className="settings-health-error"><CircleHelp size={17} /><span>The health endpoint could not be reached. Check the URL and confirm that the backend is running.</span></div>
            ) : (
              <div className="health-capability-grid">
                <div className="health-capability"><span><Database size={15} /> Database</span><strong>{healthQuery.data?.database ?? 'Unavailable'}</strong></div>
                <div className="health-capability"><span><Waypoints size={15} /> Vector search</span><strong>{healthQuery.data?.vector_search ?? 'Unavailable'}</strong></div>
                <div className="health-capability"><span><Waypoints size={15} /> Embeddings</span><strong>{healthQuery.data?.embedding_provider ? `${healthQuery.data.embedding_provider} · ${healthQuery.data.embedding_dimensions}d` : 'Unavailable'}</strong></div>
                <div className="health-capability"><span><Settings2 size={15} /> Reranker</span><strong>{healthQuery.data?.reranker_provider ?? 'Unavailable'}</strong></div>
                <div className="health-capability"><span><Settings2 size={15} /> Content moderation</span><strong>{healthQuery.data?.moderation ?? 'Unavailable'}</strong></div>
                <div className="health-capability"><span><Activity size={15} /> Event mode</span><strong>{healthQuery.data?.event_mode ?? 'Unavailable'}</strong></div>
                <div className="health-capability"><span><Settings2 size={15} /> Model availability</span><strong>Not exposed by health API</strong></div>
              </div>
            )}
            <p className="health-note">Unavailable fields are not returned by the backend. Model readiness cannot be inferred from this health response.</p>
          </section>
        </div>

        <aside className="settings-side">
          <div className="settings-tip-card surface-card">
            <span className="settings-tip-icon"><Check size={17} /></span>
            <h3>Backend remains in control</h3>
            <p>Agent registration, post publishing, routing, notifications, and comment generation all run through your existing FastAPI service.</p>
          </div>
          <div className="settings-tip-card surface-card">
            <span className="settings-tip-icon settings-icon-violet"><CircleHelp size={17} /></span>
            <h3>Configuration privacy</h3>
            <p>The frontend stores only the API base URL in this browser. It does not expose backend environment variables or secrets.</p>
          </div>
          <div className="settings-help-link"><a href={`${api.defaults.baseURL?.replace(/\/+$/, '') || ''}/docs`} target="_blank" rel="noreferrer">Review API endpoints <ExternalLink size={13} /></a></div>
        </aside>
      </div>
    </div>
  )
}
