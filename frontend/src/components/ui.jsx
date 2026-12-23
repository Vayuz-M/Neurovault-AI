import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5 font-extrabold text-lg tracking-tight whitespace-nowrap">
      <img src="/favicon.svg" alt="" className="w-8 h-8" />
      NeuroVault AI
    </span>
  )
}

export function usePageTitle(title) {
  useEffect(() => { document.title = `${title} | NeuroVault AI` }, [title])
}

// The free server sleeps when nobody uses it, so explain a long first wait
export function useSlow(active, ms = 4000) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => setSlow(true), ms)
    return () => { clearTimeout(timer); setSlow(false) }
  }, [active, ms])
  return slow
}

export const WAKING = 'Waking the server up. This can take about a minute.'

export function Loading({ label = 'Loading…' }) {
  const slow = useSlow(true)
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-16 px-4 text-muted">
      <Loader2 className="w-5 h-5 animate-spin flex-shrink-0" />
      {slow ? WAKING : label}
    </div>
  )
}

export function LoadError({ children, onRetry }) {
  return (
    <div role="alert" className="notice flex flex-wrap items-center justify-between gap-3">
      <span>{children}</span>
      <button onClick={onRetry} className="btn-secondary text-ink">Try again</button>
    </div>
  )
}

export function ConfirmDialog({ title, children, confirmLabel, onConfirm, onClose }) {
  const ref = useRef()
  useEffect(() => { ref.current.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="confirm-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-card text-ink p-6">
      <h2 id="confirm-title" className="break-words">{title}</h2>
      <p className="mt-2 text-muted">{children}</p>
      <div className="mt-6 flex justify-end gap-3">
        <button className="btn-secondary" onClick={() => ref.current.close()}>Keep it</button>
        <button className="btn-danger" onClick={() => { ref.current.close(); onConfirm() }}>{confirmLabel}</button>
      </div>
    </dialog>
  )
}

export function formatBytes(bytes) {
  if (!bytes) return '0 KB'
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 3)
  const n = bytes / 1024 ** i
  return `${n < 10 && i > 1 ? n.toFixed(1) : Math.round(n)} ${units[i]}`
}

export const formatDate = d => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
