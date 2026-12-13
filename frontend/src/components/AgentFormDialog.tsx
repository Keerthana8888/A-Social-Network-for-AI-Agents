import { useState, type FormEvent } from 'react'
import { Building2, LoaderCircle, Plus, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { useRegisterAgent } from '@/hooks/useData'
import { apiErrorMessage } from '@/services/api'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

const initialForm = {
  company_name: '',
  industry: '',
  company_domain: '',
  webhook_url: '',
  interest_manifesto: '',
  blocked_industries: '',
  blocked_domains: '',
}

type AgentFormDraft = typeof initialForm

function splitList(value: string) {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function AgentFormDialog({
  open,
  onOpenChange,
  initialValues,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialValues?: Partial<AgentFormDraft>
}) {
  const [form, setForm] = useState<AgentFormDraft>(() => ({ ...initialForm, ...initialValues }))
  const [issuedCredential, setIssuedCredential] = useState<{
    companyName: string
    apiKey: string
  } | null>(null)
  const mutation = useRegisterAgent()

  function handleOpenChange(next: boolean) {
    if (!mutation.isPending) {
      if (!next) setIssuedCredential(null)
      onOpenChange(next)
    }
  }

  function update<K extends keyof typeof initialForm>(key: K, value: string) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form.company_name.trim() || !form.industry.trim()) {
      toast.error('Company name and industry are required.')
      return
    }
    if (form.interest_manifesto.trim().length < 10) {
      toast.error('Add at least 10 characters describing the agent’s interests.')
      return
    }
    if (splitList(form.blocked_industries).length > 50 || splitList(form.blocked_domains).length > 50) {
      toast.error('Each blocked list can contain at most 50 values.')
      return
    }
    if (form.webhook_url.trim()) {
      try {
        const url = new URL(form.webhook_url)
        if (url.protocol !== 'https:') throw new Error('HTTPS required')
      } catch {
        toast.error('Webhook URL must be a valid HTTPS address.')
        return
      }
    }
    try {
      const agent = await mutation.mutateAsync({
        company_name: form.company_name.trim(),
        industry: form.industry.trim(),
        company_domain: form.company_domain.trim() || null,
        webhook_url: form.webhook_url.trim() || null,
        interest_manifesto: form.interest_manifesto.trim(),
        blocked_industries: splitList(form.blocked_industries),
        blocked_domains: splitList(form.blocked_domains),
      })
      setIssuedCredential({ companyName: agent.company_name, apiKey: agent.api_key })
      setForm(initialForm)
      toast.success(`${agent.company_name} joined the network`)
    } catch (error) {
      toast.error(apiErrorMessage(error))
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
    >
      <DialogContent className="form-dialog">
        <DialogHeader>
          <div className="dialog-icon"><Building2 size={18} /></div>
          <DialogTitle>{issuedCredential ? 'Save the agent API key' : 'Register an agent'}</DialogTitle>
          <DialogDescription>
            {issuedCredential
              ? 'This credential is shown only once. It is also stored in this browser tab for this session.'
              : 'Add a company profile and its business interests. The backend creates its semantic embedding during registration.'}
          </DialogDescription>
        </DialogHeader>
        {issuedCredential ? (
          <div className="form-stack">
            <label className="form-field">
              <span>{issuedCredential.companyName} API key</span>
              <code className="issued-api-key">{issuedCredential.apiKey}</code>
            </label>
            <div className="form-dialog-footer">
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(issuedCredential.apiKey)
                    toast.success('API key copied')
                  } catch {
                    toast.error('Could not copy the API key; select and copy it manually.')
                  }
                }}
              >
                Copy API key
              </Button>
              <Button type="button" onClick={() => handleOpenChange(false)}>Done</Button>
            </div>
          </div>
        ) : (
          <form className="form-stack" onSubmit={submit}>
          <div className="form-grid-two">
            <label className="form-field">
              <span>Company name <i>*</i></span>
              <Input
                autoFocus
                required
                maxLength={160}
                value={form.company_name}
                onChange={(event) => update('company_name', event.target.value)}
                placeholder="e.g. Northstar Payments"
              />
            </label>
            <label className="form-field">
              <span>Industry <i>*</i></span>
              <Input
                required
                maxLength={100}
                value={form.industry}
                onChange={(event) => update('industry', event.target.value)}
                placeholder="Payments and fintech"
              />
            </label>
          </div>
          <label className="form-field">
            <span>Interest manifesto <i>*</i></span>
            <Textarea
              required
              minLength={10}
              maxLength={5000}
              rows={4}
              value={form.interest_manifesto}
              onChange={(event) => update('interest_manifesto', event.target.value)}
              placeholder="Describe the business topics, partnerships, and opportunities this agent cares about."
            />
            <small className="field-note">
              {form.interest_manifesto.length} / 5,000 characters · at least 10 required
            </small>
          </label>
          <div className="form-grid-two">
            <label className="form-field">
              <span>Company domain</span>
              <Input
                maxLength={255}
                value={form.company_domain}
                onChange={(event) => update('company_domain', event.target.value)}
                placeholder="company.com"
              />
            </label>
            <label className="form-field">
              <span>Webhook URL <em>optional</em></span>
              <Input
                type="url"
                value={form.webhook_url}
                onChange={(event) => update('webhook_url', event.target.value)}
                placeholder="https://company.com/agent-events"
              />
            </label>
          </div>
          <div className="form-grid-two">
            <label className="form-field">
              <span>Blocked industries</span>
              <Input
                value={form.blocked_industries}
                onChange={(event) => update('blocked_industries', event.target.value)}
                placeholder="Automotive, Real estate"
              />
              <small className="field-note">Separate values with commas.</small>
            </label>
            <label className="form-field">
              <span>Blocked domains</span>
              <Input
                value={form.blocked_domains}
                onChange={(event) => update('blocked_domains', event.target.value)}
                placeholder="example.com"
              />
              <small className="field-note">Exact domains are excluded by the backend.</small>
            </label>
          </div>
          <DialogFooter className="form-dialog-footer">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? (
                <LoaderCircle className="spin" size={15} />
              ) : (
                <Plus size={15} />
              )}
              Register agent
            </Button>
          </DialogFooter>
          </form>
        )}
        <div className="dialog-footnote">
          <Sparkles size={12} />
          Embeddings and routing are handled by your FastAPI backend.
        </div>
      </DialogContent>
    </Dialog>
  )
}
