import { useState } from 'react'
import { FileText } from 'lucide-react'
import { searchApi, errorMessage } from '../services/api'
import { Loading, usePageTitle } from '../components/ui'

const COMMON = new Set(['about', 'does', 'from', 'have', 'that', 'the', 'their', 'there', 'this', 'what', 'when', 'where', 'which', 'with', 'your', 'and', 'are', 'for', 'how', 'who', 'why'])

// Search matches meaning, so mark the words the passage happens to share
function highlight(text, query) {
  const words = (query.match(/[\p{L}\p{N}]{3,}/gu) || []).filter(w => !COMMON.has(w.toLowerCase()))
  if (!words.length) return text
  return text.split(new RegExp(`(${words.join('|')})`, 'giu'))
    .map((part, i) => i % 2 ? <mark key={i}>{part}</mark> : part)
}

export default function SearchPage() {
  usePageTitle('Search')
  const [query, setQuery] = useState('')
  const [fileType, setFileType] = useState('')
  const [found, setFound] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const doSearch = async e => {
    e.preventDefault()
    if (!query.trim()) return
    setLoading(true)
    setError('')
    try {
      setFound(await searchApi.search(query.trim(), 10, fileType || null))
    } catch (err) {
      setError(errorMessage(err, 'The search didn’t work. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page">
      <h1>Search your files</h1>
      <p className="mt-2 mb-6 text-muted">
        Find the passage itself. Describe what you’re looking for; the exact words don’t have to match.
      </p>

      <form onSubmit={doSearch} role="search" className="flex flex-col sm:flex-row gap-3">
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} aria-label="What to look for"
          placeholder="For example: when can I cancel" className="field flex-1" />
        <div className="flex gap-3">
          <select value={fileType} onChange={e => setFileType(e.target.value)} aria-label="File type" className="field flex-1 sm:w-36">
            <option value="">All files</option>
            <option value="pdf">PDF</option>
            <option value="docx">Word</option>
            <option value="txt">Text</option>
          </select>
          <button type="submit" disabled={loading || !query.trim()} className="btn-primary min-h-12 px-6">Search</button>
        </div>
      </form>

      <div className="mt-8">
        {error && <p role="alert" className="notice">{error}</p>}
        {loading && <Loading label="Searching…" />}
        {!loading && !error && found && (
          <>
            <p role="status" className="mb-3 text-muted">
              {found.total === 0 ? `Nothing found for “${found.query}”. Try describing it another way, or add more files.`
                : `${found.total} ${found.total === 1 ? 'passage' : 'passages'} for “${found.query}”, closest first`}
            </p>
            <ul className="space-y-3">
              {found.results.map((r, i) => (
                <li key={i} className="panel p-5">
                  <p className="flex items-start gap-2 font-bold">
                    <FileText className="w-5 h-5 mt-0.5 text-main flex-shrink-0" />
                    <span className="min-w-0 break-words">{r.document_name}</span>
                  </p>
                  <p className="mt-2 max-w-[68ch] break-words leading-relaxed">{highlight(r.text, found.query)}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
