import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { api } from '../lib/api.js'

const HSK_BAR = { 1: 'bg-green-500', 2: 'bg-blue-500', 3: 'bg-purple-500', 4: 'bg-amber-500' }
const PERIODS = [
  { key: 'week', label: 'Week', days: 7 },
  { key: 'month', label: 'Month', days: 30 },
  { key: 'all', label: 'All', days: 9999 },
]

export default function Progress() {
  const qc = useQueryClient()
  const [period, setPeriod] = useState('month')

  const { data, isLoading } = useQuery({
    queryKey: ['progress'],
    queryFn: () => api.get('/api/progress').then((r) => r.data),
  })

  const assess = useMutation({
    mutationFn: () => api.post('/api/progress/assess').then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['progress'] }),
  })

  if (isLoading || !data) return <p className="py-10 text-center text-sm text-gray-400">Loading…</p>

  const { level, vocabCoverage, streak, activity } = data
  const activeDays = activity.slice(-(PERIODS.find((p) => p.key === period)?.days ?? 30)).filter((a) => a.count > 0).length

  return (
    <div className="space-y-5 pb-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Progress</h1>
        <div className="flex gap-1 rounded-lg bg-gray-100 p-0.5 text-xs dark:bg-gray-900">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              onClick={() => setPeriod(p.key)}
              className={`rounded-md px-2 py-1 font-medium ${period === p.key ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-gray-50' : 'text-gray-500'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <Hero level={level} onAssess={() => assess.mutate()} assessing={assess.isPending} />

      {assess.error && <p className="text-sm text-red-600">{assess.error.response?.data?.error || assess.error.message}</p>}

      {level.dimensions && <Breakdown dimensions={level.dimensions} />}
      {level.insights && <Insights insights={level.insights} />}

      <StreakCard streak={streak} activeDays={activeDays} period={period} activity={activity} />
      <CoverageCard coverage={vocabCoverage} />
      <Heatmap activity={activity} />
    </div>
  )
}

function fmtLevel(n) {
  return n == null ? '—' : Number(n).toFixed(1)
}

function Hero({ level, onAssess, assessing }) {
  const overall = level.overall
  const next = overall != null ? Math.min(4, Math.floor(overall) + 1) : null
  const pct = overall != null ? Math.round((overall - Math.floor(overall)) * 100) : 0
  const lastAssessed = level.lastAssessedAt ? new Date(level.lastAssessedAt).toLocaleDateString() : null

  return (
    <div className="rounded-xl bg-gray-50 p-4 dark:bg-gray-900">
      <div className="flex items-center gap-4">
        <div className="relative shrink-0">
          <img src="https://i.imgur.com/omQwSjj.jpeg" alt="" className="h-[110px] w-[92px] rounded-lg object-cover" />
          <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">
            HSK {fmtLevel(overall)}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          {level.assessed ? (
            <>
              <div className="text-3xl font-bold">{fmtLevel(overall)}</div>
              {lastAssessed && <p className="text-xs text-gray-500 dark:text-gray-400">Last assessed {lastAssessed}</p>}
              {next != null && (
                <div className="mt-3">
                  <div className="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-800">
                    <div className="h-2 rounded-full bg-blue-500 transition-all duration-700" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Progress to HSK {next}</p>
                </div>
              )}
              <p className="mt-2 text-[11px] text-gray-400">Based on vocabulary, grammar and conversation</p>
            </>
          ) : (
            <>
              <p className="text-sm text-gray-600 dark:text-gray-300">Not assessed yet.</p>
              <p className="mt-0.5 text-xs text-gray-400">Write journal entries and review cards, then run an assessment.</p>
            </>
          )}
        </div>
      </div>

      <button
        onClick={onAssess}
        disabled={assessing}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
      >
        <Sparkles size={15} /> {assessing ? 'Assessing…' : level.assessed ? 'Re-assess my level' : 'Assess my level'}
      </button>
    </div>
  )
}

function Breakdown({ dimensions }) {
  const order = ['vocabulary', 'grammar', 'writing', 'conversation', 'reading']
  return (
    <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <h2 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300">Level breakdown</h2>
      <div className="space-y-2.5">
        {order.map((k) => {
          const v = dimensions[k] ?? 0
          return (
            <div key={k}>
              <div className="mb-0.5 flex justify-between text-xs">
                <span className="capitalize text-gray-600 dark:text-gray-400">{k}</span>
                <span className="text-gray-400">HSK {fmtLevel(v)}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-800">
                <div className="h-1.5 rounded-full bg-purple-500 transition-all duration-700" style={{ width: `${(v / 4) * 100}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Insights({ insights }) {
  const blocks = [
    { key: 'strongest', label: 'Strongest area', color: 'text-green-600 dark:text-green-400' },
    { key: 'focus', label: 'Focus area', color: 'text-amber-600 dark:text-amber-400' },
    { key: 'recent_progress', label: 'Recent progress', color: 'text-blue-600 dark:text-blue-400' },
  ]
  return (
    <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <h2 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300">AI insights</h2>
      <div className="space-y-3">
        {blocks.map((b) => (
          <div key={b.key}>
            <div className={`text-xs font-semibold ${b.color}`}>{b.label}</div>
            <p className="text-sm text-gray-600 dark:text-gray-300">{insights[b.key]}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

function StreakCard({ streak, activeDays, period, activity }) {
  const last7 = activity.slice(-7)
  const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
  return (
    <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-3xl font-bold">{streak.current}</div>
          <p className="text-xs text-gray-500 dark:text-gray-400">day streak · best {streak.best}</p>
        </div>
        <p className="text-xs text-gray-400">{activeDays} active days ({period})</p>
      </div>
      <div className="mt-3 flex justify-between">
        {last7.map((d, i) => (
          <div key={d.date} className="flex flex-col items-center gap-1">
            <span className={`h-3 w-3 rounded-full ${d.count > 0 ? 'bg-green-500' : 'bg-gray-200 dark:bg-gray-800'}`} />
            <span className="text-[10px] text-gray-400">{labels[i]}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function CoverageCard({ coverage }) {
  return (
    <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <h2 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300">HSK vocabulary coverage</h2>
      <div className="space-y-2.5">
        {coverage.map((c) => {
          const pct = Math.min(100, Math.round((c.known / c.total) * 100))
          return (
            <div key={c.level}>
              <div className="mb-0.5 flex justify-between text-xs">
                <span className="text-gray-600 dark:text-gray-400">HSK {c.level}</span>
                <span className="text-gray-400">{c.known}/{c.total} · {pct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-800">
                <div className={`h-1.5 rounded-full ${HSK_BAR[c.level]} transition-all duration-700`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Heatmap({ activity }) {
  const cell = (count) => {
    if (count <= 0) return 'bg-gray-100 dark:bg-gray-800'
    if (count === 1) return 'bg-teal-200'
    if (count === 2) return 'bg-teal-400'
    return 'bg-teal-600'
  }
  return (
    <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Activity</h2>
        <div className="flex items-center gap-1 text-[10px] text-gray-400">
          Less
          <span className="h-2.5 w-2.5 rounded-sm bg-gray-100 dark:bg-gray-800" />
          <span className="h-2.5 w-2.5 rounded-sm bg-teal-200" />
          <span className="h-2.5 w-2.5 rounded-sm bg-teal-400" />
          <span className="h-2.5 w-2.5 rounded-sm bg-teal-600" />
          More
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {activity.map((d) => (
          <div key={d.date} title={`${d.date}: ${d.count}`} className={`aspect-square rounded-sm ${cell(d.count)}`} />
        ))}
      </div>
    </div>
  )
}
