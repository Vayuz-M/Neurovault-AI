import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Check, Copy, FileText, History, Plus, Square, Trash2, Volume2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import { chatApi, documentsApi, errorMessage } from '../services/api'
import { withoutSourceTags } from '../services/answerText'
import AskBox from '../components/AskBox'
import Markdown from '../components/Markdown'
import { ConfirmDialog, Loading, LoadError, usePageTitle } from '../components/ui'

const STARTERS = ['Summarize my files', 'What are the main points?', 'What dates or deadlines are mentioned?']

// ── Where an answer came from ─────────────────────────────────────────────────
function Sources({ sources, docNames }) {
  const [open, setOpen] = useState(null)
  const files = [...new Set(sources.map(s => s.document_id))]
  return (
    <div className="mt-4">
      <p className="text-sm text-muted mb-2">Passages used. Pick a file to read them.</p>
      <div className="flex flex-wrap gap-2">
        {files.map(id => (
          <button key={id} onClick={() => setOpen(o => o === id ? null : id)} aria-expanded={open === id}
            className={clsx('btn max-w-full px-3 border border-edge', open === id ? 'bg-mark text-on-mark' : 'bg-card hover:bg-soft')}>
            <FileText className="w-4 h-4 flex-shrink-0" />
            <span className="truncate">{docNames[id] || 'Deleted file'}</span>
          </button>
        ))}
      </div>
      {open && (
        <div className="mt-3 panel p-5 space-y-4 max-h-80 overflow-y-auto">
          {sources.filter(s => s.document_id === open).map((s, i) => (
            <p key={i} className="leading-loose break-words"><span className="marker">{s.text}</span></p>
          ))}
        </div>
      )}
    </div>
  )
}

function AnswerTools({ text }) {
  const [copied, setCopied] = useState(false)
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => () => window.speechSynthesis?.cancel(), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { toast.error('Your browser didn’t allow copying.') }
  }

  const listen = () => {
    window.speechSynthesis.cancel()
    if (speaking) { setSpeaking(false); return }
    // Sentence by sentence, because some browsers cut long speech short
    const plain = text.replace(/[*_#`>|]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    const parts = plain.split(/(?<=[.!?])\s+|\n+/).filter(p => p.trim())
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part)
      if (i === parts.length - 1) u.onend = () => setSpeaking(false)
      u.onerror = () => setSpeaking(false)
      window.speechSynthesis.speak(u)
    })
    setSpeaking(parts.length > 0)
  }

  return (
    <div className="mt-2 -ml-3 flex gap-1">
      <button onClick={copy} className="btn-quiet">
        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copied ? 'Copied' : 'Copy'}
      </button>
      {'speechSynthesis' in window && (
        <button onClick={listen} className="btn-quiet">
          {speaking ? <Square className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}{speaking ? 'Stop' : 'Listen'}
        </button>
      )}
    </div>
  )
}

function Message({ msg, writing, docNames, onRetry }) {
  if (msg.role === 'user') return (
    <h2 className="ml-auto w-fit max-w-[85%] rounded-2xl bg-soft px-5 py-3 text-base font-semibold whitespace-pre-wrap break-words">
      {msg.content}
    </h2>
  )
  const text = withoutSourceTags(msg.content)
  return (
    <div>
      {text && <Markdown typing={writing}>{text}</Markdown>}
      {writing && !text && <p className="text-muted animate-pulse">Looking through your files…</p>}
      {msg.error && (
        <div role="alert" className="notice mt-3 flex flex-wrap items-center justify-between gap-3">
          <span>{msg.error}</span>
          <button onClick={() => onRetry(msg)} className="btn-secondary text-ink">Try again</button>
        </div>
      )}
      {!writing && !msg.error && <AnswerTools text={text} />}
      {!writing && !msg.error && msg.sources?.length > 0 && <Sources sources={msg.sources} docNames={docNames} />}
    </div>
  )
}

// ── Past questions ────────────────────────────────────────────────────────────
function PastQuestions({ sessions, activeId, onPick, onNew, onDelete }) {
  return (
    <>
      <button onClick={onNew} className="btn-primary w-full"><Plus className="w-5 h-5" /> New question</button>
      <h2 className="mt-6 mb-2 px-2 text-base">Past questions</h2>
      {sessions.length === 0 && <p className="px-2 text-muted">None yet.</p>}
      <ul className="space-y-1">
        {sessions.map(s => (
          <li key={s.id} className={clsx('flex items-center rounded-lg hover:bg-soft', s.id === activeId && 'bg-soft')}>
            <button onClick={() => onPick(s.id)} aria-current={s.id === activeId || undefined}
              className={clsx('flex-1 min-w-0 min-h-11 px-2 text-left truncate', s.id === activeId && 'font-bold')}>
              {s.title}
            </button>
            <button onClick={() => onDelete(s)} aria-label={`Delete “${s.title}”`} className="btn-icon hover:text-bad">
              <Trash2 className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function FilePicker({ docs, selected, onChange, onClose }) {
  const ref = useRef()
  useEffect(() => { ref.current.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="pick-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-card text-ink p-6">
      <h2 id="pick-title">Which files should answers use?</h2>
      <p className="mt-1 text-muted">Leave them all unchecked to use everything.</p>
      <div className="my-4 max-h-[50vh] overflow-y-auto">
        {docs.map(d => (
          <label key={d.id} className="flex items-center gap-3 min-h-11 px-2 rounded-lg hover:bg-soft cursor-pointer">
            <input type="checkbox" className="w-5 h-5 accent-main flex-shrink-0" checked={selected.includes(d.id)}
              onChange={e => onChange(e.target.checked ? [...selected, d.id] : selected.filter(x => x !== d.id))} />
            <span className="min-w-0 break-words">{d.original_name}</span>
          </label>
        ))}
      </div>
      <button onClick={() => ref.current.close()} className="btn-primary w-full">Done</button>
    </dialog>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function ChatPage() {
  usePageTitle('Ask')
  const { sessionId } = useParams()
  const { state } = useLocation()
  const navigate = useNavigate()

  const [sessions, setSessions] = useState([])
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [streaming, setStreaming] = useState(null)   // id of the answer being written
  const [docs, setDocs] = useState(null)
  const [selected, setSelected] = useState(state?.docs || [])
  const [picking, setPicking] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [deleting, setDeleting] = useState(null)

  const scrollRef = useRef()
  const followRef = useRef(true)   // stop following new text once the reader scrolls up
  const viewRef = useRef(0)        // changes when another conversation is opened
  const shownRef = useRef(null)    // the conversation already on screen
  const startedRef = useRef(false)

  const docNames = Object.fromEntries((docs || []).map(d => [d.id, d.original_name]))
  const ready = (docs || []).filter(d => d.status === 'ready')

  useEffect(() => {
    chatApi.listSessions().then(setSessions).catch(() => {})
    documentsApi.list().then(setDocs).catch(() => {})
  }, [])

  const loadMessages = useCallback(() => {
    const view = ++viewRef.current
    setMessages([])
    setFailed(false)
    followRef.current = true
    if (!sessionId) { setLoading(false); return }
    setLoading(true)
    chatApi.getMessages(sessionId)
      .then(m => { if (view === viewRef.current) setMessages(m) })
      .catch(() => { if (view === viewRef.current) setFailed(true) })
      .finally(() => { if (view === viewRef.current) setLoading(false) })
  }, [sessionId])

  useEffect(() => {
    const target = sessionId || 'new'
    if (shownRef.current === target) return
    shownRef.current = target
    loadMessages()
  }, [sessionId, loadMessages])

  useEffect(() => {
    const el = scrollRef.current
    if (el && followRef.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const ask = async text => {
    if (streaming) return
    const view = viewRef.current
    const id = `new-${Date.now()}`
    const update = change => setMessages(m => m.map(x => x.id === id ? { ...x, ...change(x) } : x))
    let session = sessionId
    let finished = false

    followRef.current = true
    setStreaming(id)
    setMessages(m => [...m, { id: `${id}-q`, role: 'user', content: text }, { id, role: 'assistant', content: '', question: text }])

    try {
      const res = await chatApi.sendMessage(text, sessionId, selected.length ? selected : null)
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        // A network chunk can end mid-line, so keep the unfinished part
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop()
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const event = JSON.parse(line.slice(6))
          session = event.session_id || session
          if (event.type === 'sources') update(() => ({ sources: event.data }))
          else if (event.type === 'token') update(x => ({ content: x.content + event.data }))
          else if (event.type === 'done') finished = true
          else if (event.type === 'error') { finished = true; update(() => ({ error: event.data })) }
        }
      }
      if (!finished) update(() => ({ error: 'The answer was cut off.' }))
    } catch (err) {
      update(() => ({ error: errorMessage(err, 'We couldn’t get an answer. Check your connection.') }))
    } finally {
      setStreaming(null)
    }

    if (session !== sessionId) {
      chatApi.listSessions().then(setSessions).catch(() => {})
      // Don't pull the reader back if they have opened something else
      if (view === viewRef.current) {
        shownRef.current = session
        navigate(`/chat/${session}`, { replace: true })
      }
    }
  }

  // A question typed on the home page
  useEffect(() => {
    if (!state?.ask || startedRef.current) return
    startedRef.current = true
    navigate('/chat', { replace: true, state: null })
    ask(state.ask)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const retry = msg => {
    setMessages(m => m.filter(x => x.id !== msg.id && x.id !== `${msg.id}-q`))
    ask(msg.question)
  }

  const startNew = () => {
    setHistoryOpen(false)
    if (sessionId) navigate('/chat')
    else loadMessages()
  }

  const remove = async s => {
    try {
      await chatApi.deleteSession(s.id)
      setSessions(list => list.filter(x => x.id !== s.id))
      if (s.id === sessionId) navigate('/chat')
    } catch { toast.error('We couldn’t delete that. Please try again.') }
  }

  const history = (
    <PastQuestions sessions={sessions} activeId={sessionId} onNew={startNew}
      onPick={id => { setHistoryOpen(false); navigate(`/chat/${id}`) }} onDelete={setDeleting} />
  )
  const empty = messages.length === 0 && !loading && !failed

  return (
    <div className="h-full flex">
      <aside className="hidden lg:block w-72 flex-shrink-0 border-r bg-card p-4 overflow-y-auto">{history}</aside>

      {historyOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-card p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Past questions"
          onKeyDown={e => e.key === 'Escape' && setHistoryOpen(false)}>
          <div className="flex justify-end mb-2">
            <button autoFocus onClick={() => setHistoryOpen(false)} aria-label="Close" className="btn-icon"><X className="w-6 h-6" /></button>
          </div>
          {history}
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="lg:hidden flex justify-between px-2 py-1 border-b bg-card">
          <button onClick={() => setHistoryOpen(true)} className="btn-quiet"><History className="w-5 h-5" /> Past questions</button>
          {!empty && <button onClick={startNew} className="btn-quiet"><Plus className="w-5 h-5" /> New</button>}
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto"
          onScroll={e => { const el = e.currentTarget; followRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}>
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 min-h-full flex flex-col">
            {loading && <Loading />}
            {failed && <LoadError onRetry={loadMessages}>We couldn’t open this conversation.</LoadError>}
            {empty && (
              <div className="my-auto">
                <h1>Ask your files a question</h1>
                {docs && ready.length === 0 ? (
                  <>
                    <p className="mt-2 mb-5 text-muted">
                      {docs.length ? 'Your files aren’t ready yet. Check how they’re doing, then come back.' : 'Add a file first, so there’s something to answer from.'}
                    </p>
                    <Link to="/documents" className="btn-primary">{docs.length ? 'See your files' : 'Add a file'}</Link>
                  </>
                ) : (
                  <>
                    <p className="mt-2 mb-5 text-muted">Write it the way you’d ask a person. Or start with one of these:</p>
                    <ul className="space-y-2">
                      {STARTERS.map(q => (
                        <li key={q}><button onClick={() => ask(q)} disabled={!!streaming} className="btn-secondary text-left">{q}</button></li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
            <div className="space-y-8">
              {messages.map(msg => (
                <Message key={msg.id} msg={msg} docNames={docNames} onRetry={retry}
                  writing={msg.id === streaming && !msg.error} />
              ))}
            </div>
          </div>
        </div>
        <p role="status" className="sr-only">{streaming ? 'Writing an answer' : messages.length ? 'Answer finished' : ''}</p>

        <div className="border-t bg-card">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3">
            <AskBox onAsk={ask} busy={!!streaming} />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 text-sm text-muted">
              {ready.length > 0 && (
                <button onClick={() => setPicking(true)} className="btn-quiet -ml-3 min-w-0 max-w-full text-sm">
                  <FileText className="w-4 h-4 flex-shrink-0" />
                  <span className="truncate">
                    {selected.length === 0 ? 'Using all your files'
                      : selected.length === 1 ? `Only using ${docNames[selected[0]] || '1 file'}` : `Only using ${selected.length} files`}
                  </span>
                </button>
              )}
              <span className="hidden sm:inline">AI can get things wrong. Check the passages.</span>
            </div>
          </div>
        </div>
      </div>

      {picking && <FilePicker docs={ready} selected={selected} onChange={setSelected} onClose={() => setPicking(false)} />}
      {deleting && (
        <ConfirmDialog title={`Delete “${deleting.title}”?`} confirmLabel="Delete" onConfirm={() => remove(deleting)} onClose={() => setDeleting(null)}>
          The question and its answers will be gone for good.
        </ConfirmDialog>
      )}
    </div>
  )
}
