import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Loader2, AlertCircle, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import { documentsApi, errorMessage } from '../services/api'
import Markdown from '../components/Markdown'
import Uploader from '../components/Uploader'
import { ConfirmDialog, Loading, LoadError, formatBytes, formatDate, usePageTitle } from '../components/ui'

const FILTERS = [['all', 'All'], ['pdf', 'PDF'], ['docx', 'Word'], ['txt', 'Text']]
const ACTIONS = [
  { key: 'summary', label: 'Summary', run: documentsApi.summarize },
  { key: 'insights', label: 'Key points', run: documentsApi.insights },
]

function FileRow({ doc, onDeleted }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(null)
  const [results, setResults] = useState({})
  const [busy, setBusy] = useState(null)
  const [confirming, setConfirming] = useState(false)

  const show = async ({ key, run }) => {
    if (open === key) { setOpen(null); return }
    if (results[key]) { setOpen(key); return }
    setBusy(key)
    try {
      const data = await run(doc.id)
      setResults(r => ({ ...r, [key]: { text: data[key], partial: data.partial } }))
      setOpen(key)
    } catch (err) {
      toast.error(errorMessage(err, 'That didn’t work. Please try again.'))
    } finally {
      setBusy(null)
    }
  }

  const remove = async () => {
    try {
      await documentsApi.delete(doc.id)
      onDeleted(doc.id)
    } catch {
      toast.error('We couldn’t delete that file. Please try again.')
    }
  }

  return (
    <li className="panel p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <FileText className="w-6 h-6 mt-0.5 text-main flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="font-bold break-words">{doc.original_name}</p>
          <p className="text-sm text-muted">
            {[formatBytes(doc.file_size),
              doc.page_count > 0 && `${doc.page_count} ${doc.page_count === 1 ? 'page' : 'pages'}`,
              `added ${formatDate(doc.created_at)}`].filter(Boolean).join(', ')}
          </p>
          {doc.status === 'processing' && (
            <p role="status" className="mt-2 flex items-center gap-2 font-semibold">
              <Loader2 className="w-4 h-4 animate-spin" /> Reading this file. You can ask about it soon.
            </p>
          )}
          {doc.status === 'error' && (
            <p className="mt-2 flex items-start gap-2 text-bad">
              <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
              <span>This file couldn’t be read. {doc.error_msg}</span>
            </p>
          )}
        </div>
        <button onClick={() => setConfirming(true)} aria-label={`Delete ${doc.original_name}`} className="btn-icon -mt-2 -mr-2 hover:text-bad">
          <Trash2 className="w-5 h-5" />
        </button>
      </div>

      {doc.status === 'ready' && (
        <div className="mt-3 flex flex-wrap gap-1 -ml-3 sm:ml-6">
          <button onClick={() => navigate('/chat', { state: { docs: [doc.id] } })} className="btn-quiet">Ask about it</button>
          {ACTIONS.map(a => (
            <button key={a.key} onClick={() => show(a)} disabled={!!busy} aria-expanded={open === a.key}
              className={clsx('btn-quiet', open === a.key && 'bg-soft')}>
              {busy === a.key && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy === a.key ? 'Writing…' : a.label}
            </button>
          ))}
        </div>
      )}

      {open && <div className="mt-3 pt-4 border-t sm:ml-9">
          {results[open].partial && <p className="mb-3 text-muted">This is a long file, so this covers only the first part.</p>}
          <Markdown>{results[open].text}</Markdown>
        </div>}

      {confirming && (
        <ConfirmDialog title={`Delete ${doc.original_name}?`} confirmLabel="Delete file"
          onConfirm={remove} onClose={() => setConfirming(false)}>
          Answers will no longer use it. This can’t be undone.
        </ConfirmDialog>
      )}
    </li>
  )
}

export default function DocumentsPage() {
  usePageTitle('Files')
  const [docs, setDocs] = useState(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState('all')

  const load = useCallback(() => {
    documentsApi.list().then(d => { setDocs(d); setFailed(false) }).catch(() => setFailed(true))
  }, [])
  useEffect(() => { load() }, [load])

  // Keep checking while a file is still being read
  const reading = docs?.some(d => d.status === 'processing')
  useEffect(() => {
    if (!reading) return
    const timer = setInterval(load, 3000)
    return () => clearInterval(timer)
  }, [reading, load])

  const types = FILTERS.filter(([key]) => key === 'all' || docs?.some(d => d.file_type === key))
  const active = types.some(([key]) => key === filter) ? filter : 'all'
  const shown = (docs || []).filter(d => active === 'all' || d.file_type === active)

  return (
    <div className="page">
      <h1 className="mb-6">Your files</h1>
      <Uploader onUploaded={load} />

      <div className="mt-8">
        {failed && <LoadError onRetry={load}>We couldn’t load your files.</LoadError>}
        {!docs && !failed && <Loading label="Loading your files…" />}
        {docs?.length === 0 && <p className="py-8 text-center text-muted">Nothing here yet. Files you add will show up in this list.</p>}

        {types.length > 2 && (
          <div role="group" aria-label="Show" className="mb-4 flex flex-wrap gap-2">
            {types.map(([key, label]) => (
              <button key={key} onClick={() => setFilter(key)} aria-pressed={active === key}
                className={active === key ? 'btn-primary' : 'btn-secondary'}>
                {label}
              </button>
            ))}
          </div>
        )}

        <ul className="space-y-3">
          {shown.map(doc => (
            <FileRow key={doc.id} doc={doc} onDeleted={id => setDocs(d => d.filter(x => x.id !== id))} />
          ))}
        </ul>
      </div>
    </div>
  )
}
