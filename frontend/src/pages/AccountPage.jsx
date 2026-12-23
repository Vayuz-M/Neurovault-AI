import { useState } from 'react'
import toast from 'react-hot-toast'
import { authApi, errorMessage } from '../services/api'
import { useAuth } from '../context/AuthContext'
import PasswordField from '../components/PasswordField'
import { usePageTitle } from '../components/ui'

const FAILED = 'That didn’t work. Check your connection and try again.'

// A titled form that shows its own errors and disables itself while saving
function Section({ title, intro, action, busyLabel, danger, onSubmit, children }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async e => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSubmit()
    } catch (err) {
      setError(errorMessage(err, FAILED))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="panel p-5 sm:p-6 space-y-4">
      <h2>{title}</h2>
      {intro && <p className="text-muted">{intro}</p>}
      {children}
      {error && <p role="alert" className="notice">{error}</p>}
      <button type="submit" disabled={busy} className={danger ? 'btn-danger' : 'btn-primary'}>{busy ? busyLabel : action}</button>
    </form>
  )
}

export default function AccountPage() {
  usePageTitle('Your account')
  const { user, updateName, changePassword, logout } = useAuth()
  const [name, setName] = useState(user.full_name)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [deletePassword, setDeletePassword] = useState('')

  const saveName = async () => {
    await updateName(name.trim())
    toast.success('Name saved')
  }
  const savePassword = async () => {
    await changePassword(current, next)
    setCurrent('')
    setNext('')
    toast.success('Password changed. Other devices are signed out.')
  }
  const remove = async () => {
    await authApi.deleteAccount(deletePassword)
    toast.success('Your account and files are deleted.')
    logout()
  }

  return (
    <div className="page max-w-2xl space-y-6">
      <div>
        <h1>Your account</h1>
        <p className="mt-2 text-muted break-words">{user.email}</p>
      </div>

      <Section title="Your name" action="Save name" busyLabel="Saving…" onSubmit={saveName}>
        <input required pattern=".*\S.*" maxLength={255} autoComplete="name" aria-label="Your name" className="field"
          value={name} onChange={e => setName(e.target.value)} />
      </Section>

      <Section title="Change your password" action="Change password" busyLabel="Changing…" onSubmit={savePassword}>
        <input type="hidden" autoComplete="username" value={user.email} readOnly />
        <PasswordField id="current" label="Current password" autoComplete="current-password"
          value={current} onChange={e => setCurrent(e.target.value)} />
        <PasswordField id="next" label="New password" autoComplete="new-password" minLength={8} hint="At least 8 characters"
          value={next} onChange={e => setNext(e.target.value)} />
      </Section>

      <Section title="Delete your account" action="Delete my account" busyLabel="Deleting…" danger onSubmit={remove}
        intro="This deletes your files, questions and answers right away. It can’t be undone.">
        <PasswordField id="delete-password" label="Enter your password to confirm" autoComplete="off"
          value={deletePassword} onChange={e => setDeletePassword(e.target.value)} />
      </Section>
    </div>
  )
}
