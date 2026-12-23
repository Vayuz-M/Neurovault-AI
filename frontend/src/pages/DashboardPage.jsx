import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FileText, MessageSquare } from 'lucide-react'
import { dashboardApi } from '../services/api'
import { useAuth } from '../context/AuthContext'
import AskBox from '../components/AskBox'
import Uploader from '../components/Uploader'
import { Loading, LoadError, formatBytes, formatDate, usePageTitle } from '../components/ui'

const STATUS = { processing: 'Being read', error: 'Couldn’t be read' }

function WeekChart({ trend, total }) {
  const most = Math.max(...trend.map(d => d.queries), 1)
  return (
    <section>
      <h2>Your week</h2>
      <p className="text-muted">{total === 1 ? '1 question' : `${total} questions`} in the last 7 days</p>
      <ul className="mt-4 grid grid-cols-7 gap-2 max-w-lg">
        {trend.map((d, i) => (
          <li key={d.date} title={`${d.date}: ${d.queries}`} className="text-center text-sm">
            <div aria-hidden="true" className="h-24 flex flex-col justify-end items-center border-b border-edge">
              {d.queries > 0 && <>
                <span className="font-semibold">{d.queries}</span>
                <span className="w-6 rounded-t bg-main" style={{ height: `${(d.queries / most) * 70}%` }} />
              </>}
            </div>
            <span aria-hidden="true" className="block mt-1.5 text-muted">{i === trend.length - 1 ? 'Today' : d.date.split(' ')[1]}</span>
            <span className="sr-only">{d.date}: {d.queries} questions</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function RecentList({ title, to, linkLabel, items }) {
  return (
    <section className="min-w-0">
      <div className="flex items-baseline justify-between gap-4 mb-3">
        <h2>{title}</h2>
        <Link to={to} className="font-semibold text-main underline underline-offset-4">{linkLabel}</Link>
      </div>
      <ul className="panel divide-y overflow-hidden">
        {items.map(({ id, icon: Icon, name, note, href }) => (
          <li key={id}>
            <Link to={href} className="flex items-center gap-3 px-4 py-3 hover:bg-soft">
              <Icon className="w-5 h-5 text-main flex-shrink-0" />
              <span className="min-w-0">
                <span className="block font-semibold truncate">{name}</span>
                <span className="block text-sm text-muted">{note}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function DashboardPage() {
  usePageTitle('Home')
  const { user } = useAuth()
  const navigate = useNavigate()
  const [stats, setStats] = useState(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    setFailed(false)
    dashboardApi.stats().then(setStats).catch(() => setFailed(true))
  }, [])
  useEffect(() => { load() }, [load])

  if (failed) return <div className="page"><LoadError onRetry={load}>We couldn’t load your home page.</LoadError></div>
  if (!stats) return <Loading />

  const name = user?.full_name?.trim().split(' ')[0]
  const { documents, usage, trend, recent_documents: files, recent_chats: chats } = stats

  if (documents.total === 0) return (
    <div className="page max-w-2xl">
      <h1>Hello, {name}</h1>
      <p className="mt-2 mb-8 text-lg text-muted">
        Start with one file: a contract, a manual, class notes, anything with words in it. Then ask it a question.
      </p>
      <Uploader onUploaded={() => navigate('/documents')} />
      {chats.length > 0 && (
        <div className="mt-10">
          <RecentList title="Past questions" to="/chat" linkLabel="Ask something new"
            items={chats.map(c => ({ id: c.id, icon: MessageSquare, name: c.title, note: formatDate(c.updated_at), href: `/chat/${c.id}` }))} />
        </div>
      )}
    </div>
  )

  return (
    <div className="page space-y-12">
      <section>
        <h1 className="mb-5">What would you like to know, {name}?</h1>
        <AskBox onAsk={ask => navigate('/chat', { state: { ask } })} />
        <p className="mt-3 text-muted">
          {documents.ready === 0 ? 'None of your files are ready yet.' : documents.ready === 1 ? '1 file is ready to answer from.' : `${documents.ready} files are ready to answer from.`}
        </p>
      </section>

      <div className="grid md:grid-cols-2 gap-10">
        <RecentList title="Recent files" to="/documents" linkLabel="All files"
          items={files.map(d => ({ id: d.id, icon: FileText, name: d.name, note: STATUS[d.status] || `Added ${formatDate(d.created_at)}`, href: '/documents' }))} />
        {chats.length > 0 && (
          <RecentList title="Past questions" to="/chat" linkLabel="Ask something new"
            items={chats.map(c => ({ id: c.id, icon: MessageSquare, name: c.title, note: formatDate(c.updated_at), href: `/chat/${c.id}` }))} />
        )}
      </div>

      {usage.queries_this_week > 0 && <WeekChart trend={trend} total={usage.queries_this_week} />}
      <p className="text-sm text-muted">Your files use {formatBytes(documents.total_size_bytes)} of storage.</p>
    </div>
  )
}
