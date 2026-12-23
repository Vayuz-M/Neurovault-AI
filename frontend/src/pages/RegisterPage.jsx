import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { errorMessage } from '../services/api'
import { useAuth } from '../context/AuthContext'
import AuthShell from '../components/AuthShell'
import PasswordField from '../components/PasswordField'
import { usePageTitle, useSlow, WAKING } from '../components/ui'

export default function RegisterPage() {
  usePageTitle('Create an account')
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ fullName: '', email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const slow = useSlow(loading)
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  const handleSubmit = async e => {
    e.preventDefault()
    if (form.password.length < 8) { setError('Use at least 8 characters for your password.'); return }
    setLoading(true)
    setError('')
    try {
      await register(form.email, form.fullName, form.password)
      navigate('/dashboard')
    } catch (err) {
      setError(errorMessage(err, 'We couldn’t reach the server. Check your connection and try again.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Create your account" intro="It’s free. Then add a file and ask it something.">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="name" className="block font-semibold mb-1.5">Your name</label>
          <input id="name" required autoComplete="name" className="field" value={form.fullName} onChange={set('fullName')} />
        </div>
        <div>
          <label htmlFor="email" className="block font-semibold mb-1.5">Email</label>
          <input id="email" type="email" required autoComplete="email" className="field" value={form.email} onChange={set('email')} />
        </div>
        <PasswordField autoComplete="new-password" hint="At least 8 characters" value={form.password} onChange={set('password')} />
        {error && <p role="alert" className="notice">{error}</p>}
        <button type="submit" disabled={loading} className="btn-primary w-full min-h-12">
          {loading ? 'Creating your account…' : 'Create account'}
        </button>
        <p role="status" className="text-muted">{slow && WAKING}</p>
      </form>
      <p>
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-main underline underline-offset-4">Sign in</Link>
      </p>
    </AuthShell>
  )
}
