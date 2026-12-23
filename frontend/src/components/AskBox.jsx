import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Loader2, Mic, Square } from 'lucide-react'
import toast from 'react-hot-toast'

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition

export default function AskBox({ onAsk, busy, autoFocus }) {
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const boxRef = useRef()
  const recRef = useRef()

  // Grow with the text, and shrink back after sending
  useEffect(() => {
    const el = boxRef.current
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [text])

  useEffect(() => () => recRef.current?.abort(), [])

  const submit = e => {
    e?.preventDefault()
    if (!text.trim() || busy) return
    recRef.current?.abort()
    onAsk(text.trim())
    setText('')
  }

  const talk = () => {
    if (listening) { recRef.current.stop(); return }
    const rec = new SpeechRecognition()
    rec.lang = navigator.language
    rec.onresult = e => setText(t => `${t} ${e.results[0][0].transcript}`.trim())
    rec.onend = () => setListening(false)
    rec.onerror = e => {
      if (e.error === 'not-allowed') toast.error('Allow the microphone in your browser to speak a question.')
      else if (e.error === 'no-speech') toast.error('We didn’t hear anything. Try again.')
      else if (e.error !== 'aborted') toast.error('Voice typing isn’t working right now. You can type instead.')
    }
    rec.start()
    recRef.current = rec
    setListening(true)
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-1 p-1.5 rounded-2xl border-2 border-edge bg-card focus-within:border-main">
      <textarea ref={boxRef} rows={1} value={text} autoFocus={autoFocus} aria-label="Your question"
        onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e) }}
        placeholder={listening ? 'Listening…' : 'Ask about your files'}
        className="flex-1 min-w-0 resize-none bg-transparent px-3 py-2.5 placeholder:text-muted focus-visible:outline-none" />
      {SpeechRecognition && (
        <button type="button" onClick={talk} className="btn-icon" aria-label={listening ? 'Stop listening' : 'Speak your question'}>
          {listening ? <Square className="w-5 h-5 text-bad fill-current" /> : <Mic className="w-5 h-5" />}
        </button>
      )}
      <button type="submit" disabled={!text.trim() || busy} aria-label="Ask" className="btn-primary w-11 px-0 flex-shrink-0">
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <ArrowUp className="w-5 h-5" />}
      </button>
    </form>
  )
}
