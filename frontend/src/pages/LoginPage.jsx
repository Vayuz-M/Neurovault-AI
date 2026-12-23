import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { errorMessage } from '../services/api'
import { useAuth } from '../context/AuthContext'
import AuthShell from '../components/AuthShell'
import PasswordField from '../components/PasswordField'
import { usePageTitle, useSlow, WAKING } from '../components/ui'

export default function LoginPage() {
  usePageTitle('Sign in')
  const { login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const slow = useSlow(loading)

  const handleSubmit = async e => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await login(email, password)
      navigate('/dashboard')
    } catch (err) {
      setError(errorMessage(err, 'We couldn’t reach the server. Check your connection and try again.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Welcome back" intro="Sign in to ask questions about your files.">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="email" className="block font-semibold mb-1.5">Email</label>
          <input id="email" type="email" required autoComplete="email" className="field"
            value={email} onChange={e => setEmail(e.target.value)} />
        </div>
        <PasswordField autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
        {error && <p role="alert" className="notice">{error}</p>}
        <button type="submit" disabled={loading} className="btn-primary w-full min-h-12">
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
        <p role="status" className="text-muted">{slow && WAKING}</p>
      </form>
      <p>
        New here?{' '}
        <Link to="/register" className="font-semibold text-main underline underline-offset-4">Create a free account</Link>
      </p>
    </AuthShell>
  )
}
