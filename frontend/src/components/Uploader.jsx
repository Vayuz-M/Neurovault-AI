import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import clsx from 'clsx'
import { documentsApi, errorMessage } from '../services/api'

const TYPES = ['pdf', 'docx', 'txt']
const MAX_MB = 50

export default function Uploader({ onUploaded }) {
  const inputRef = useRef()
  const [dragging, setDragging] = useState(false)
  const [current, setCurrent] = useState(null)
  const [problems, setProblems] = useState([])

  const addFiles = async files => {
    if (current || !files.length) return
    const failed = []
    setProblems([])
    for (const file of files) {
      if (!TYPES.includes(file.name.split('.').pop().toLowerCase())) {
        failed.push(`${file.name}: this type isn’t supported. Use PDF, Word (.docx) or plain text (.txt).`)
        continue
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        failed.push(`${file.name}: too big. The limit is ${MAX_MB} MB.`)
        continue
      }
      setCurrent({ name: file.name, progress: 0 })
      try {
        await documentsApi.upload(file, progress => setCurrent({ name: file.name, progress }))
        onUploaded()
      } catch (err) {
        failed.push(`${file.name}: ${errorMessage(err, 'the upload didn’t finish. Please try again.')}`)
      }
    }
    setCurrent(null)
    setProblems(failed)
  }

  return (
    <div>
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); addFiles([...e.dataTransfer.files]) }}
        className={clsx('rounded-2xl border-2 border-dashed px-5 py-7 text-center',
          dragging ? 'border-main bg-soft' : 'border-edge bg-card')}
      >
        <input ref={inputRef} type="file" multiple accept=".pdf,.docx,.txt" className="hidden" aria-label="Choose files"
          onChange={e => { addFiles([...e.target.files]); e.target.value = '' }} />
        {current ? (
          <div role="status">
            <p className="font-semibold break-words">
              {current.progress < 100 ? `Uploading ${current.name}` : `Saving ${current.name}…`}
            </p>
            <progress max="100" value={current.progress} aria-label="Upload progress" className="mt-3 w-full max-w-xs accent-main" />
          </div>
        ) : (
          <>
            <button onClick={() => inputRef.current.click()} className="btn-primary">
              <Upload className="w-5 h-5" /> Add files
            </button>
            <p className="mt-3 text-muted">
              <span className="hidden md:inline">You can also drop them here. </span>
              PDF, Word or plain text, up to {MAX_MB} MB each.
            </p>
          </>
        )}
      </div>
      {problems.length > 0 && (
        <ul role="alert" className="notice mt-3 space-y-1 break-words">
          {problems.map(p => <li key={p}>{p}</li>)}
        </ul>
      )}
    </div>
  )
}
