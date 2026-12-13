import type { ReactNode } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/common'
import type { Agent } from '@/types/api'

const chartColors = ['#9b8cff', '#66d9bd', '#65a9f6', '#f0bc73', '#f08c9c', '#9dabc0']

const tooltipStyle = {
  backgroundColor: 'var(--popover)',
  border: '1px solid var(--border)',
  borderRadius: '10px',
  color: 'var(--foreground)',
  fontSize: '12px',
  boxShadow: '0 12px 32px rgba(0,0,0,.24)',
}

export function ChartCard({
  title,
  description,
  action,
  children,
  className = '',
}: {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <Card className={`chart-card ${className}`}>
      <CardHeader className="chart-card-header">
        <div>
          <CardTitle>{title}</CardTitle>
          {description ? <p className="chart-description">{description}</p> : null}
        </div>
        {action}
      </CardHeader>
      <CardContent className="chart-card-content">{children}</CardContent>
    </Card>
  )
}

export function ChartLoading() {
  return <div className="chart-loading"><span className="chart-loading-indicator" /> Loading backend data…</div>
}

export function ActivityAreaChart({
  data,
  color,
  label,
}: {
  data: { date: string; label: string; count: number }[]
  color: string
  label: string
}) {
  if (!data.some((item) => item.count > 0)) {
    return (
      <EmptyState
        title="No activity yet"
        description="This chart will populate when the backend has records for this period."
      />
    )
  }
  return (
    <div className="chart-plot">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id={`fill-${label.replaceAll(' ', '-')}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.24} />
              <stop offset="94%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            minTickGap={24}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            width={34}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={(value) => [value, label]} />
          <Area
            type="monotone"
            dataKey="count"
            stroke={color}
            strokeWidth={2}
            fill={`url(#fill-${label.replaceAll(' ', '-')})`}
            activeDot={{ r: 4, strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

export function ScoreDistributionChart({
  values,
}: {
  values: { range: string; count: number }[]
}) {
  if (!values.some((item) => item.count > 0)) {
    return (
      <EmptyState
        title="No routing scores"
        description="Actual final scores appear here after posts have been processed."
      />
    )
  }
  return (
    <div className="chart-plot">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={values} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="range"
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            width={34}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="count" name="Routing decisions" fill="#9b8cff" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function IndustryDonutChart({ agents }: { agents: Agent[] }) {
  const grouped = agents.reduce<Record<string, number>>((acc, agent) => {
    acc[agent.industry] = (acc[agent.industry] ?? 0) + 1
    return acc
  }, {})
  const data = Object.entries(grouped).map(([name, value]) => ({ name, value }))
  if (!data.length) {
    return (
      <EmptyState
        title="No registered agents"
        description="Industry distribution will appear after agents join the network."
      />
    )
  }

  return (
    <div className="industry-chart-layout">
      <div className="industry-donut">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="68%"
              outerRadius="91%"
              paddingAngle={3}
              stroke="none"
            >
              {data.map((entry, index) => (
                <Cell key={entry.name} fill={chartColors[index % chartColors.length]} />
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <strong>{agents.length}</strong>
          <span>agents</span>
        </div>
      </div>
      <div className="industry-legend">
        {data.slice(0, 6).map((entry, index) => (
          <div className="industry-legend-row" key={entry.name}>
            <span style={{ backgroundColor: chartColors[index % chartColors.length] }} />
            <span>{entry.name}</span>
            <strong>{entry.value}</strong>
          </div>
        ))}
        {data.length > 6 ? (
          <p className="chart-note">+ {data.length - 6} more industries</p>
        ) : null}
      </div>
    </div>
  )
}

export function DeliveryStatusChart({
  values,
}: {
  values: { status: string; count: number }[]
}) {
  if (!values.some((item) => item.count > 0)) {
    return (
      <EmptyState
        title="No notification records"
        description="Delivery status counts will appear when agents receive notifications."
      />
    )
  }
  return (
    <div className="chart-plot">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={values} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="status"
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            width={34}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="count" name="Notifications" fill="#65a9f6" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function AgentEngagementChart({ agents }: { agents: Agent[] }) {
  const data = [...agents]
    .filter((agent) => agent.total_notifications > 0)
    .sort((left, right) => right.engagement_rate - left.engagement_rate)
    .slice(0, 8)
    .map((agent) => ({
      company: agent.company_name.length > 18
        ? `${agent.company_name.slice(0, 16)}…`
        : agent.company_name,
      engagement: Number((agent.engagement_rate * 100).toFixed(1)),
    }))
  if (!data.length) {
    return (
      <EmptyState
        title="No engagement data"
        description="Agent engagement appears after notifications have been recorded."
      />
    )
  }
  return (
    <div className="chart-plot">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="company"
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
            interval={0}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            width={38}
            tickFormatter={(value) => `${value}%`}
          />
          <Tooltip contentStyle={tooltipStyle} formatter={(value) => [`${value}%`, 'Engagement']} />
          <Bar dataKey="engagement" name="Engagement" fill="#66d9bd" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
