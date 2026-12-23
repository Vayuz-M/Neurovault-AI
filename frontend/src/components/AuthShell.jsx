import { useEffect } from 'react'
import { authApi } from '../services/api'
import { Logo } from './ui'

// Sign-in and sign-up share this frame. The picture shows what the app does:
// a question, and the line in the document that answers it.
export default function AuthShell({ title, intro, children }) {
  useEffect(() => { authApi.wake() }, [])
  return (
    <div className="min-h-dvh grid lg:grid-cols-2">
      <main className="flex flex-col px-5 sm:px-10 py-6 bg-card">
        <Logo />
        <div className="w-full max-w-md m-auto py-10">
          <h1>{title}</h1>
          <p className="mt-2 mb-8 text-muted">{intro}</p>
          {children}
        </div>
      </main>
      <aside className="hidden lg:flex items-center justify-center p-12 bg-soft" aria-label="Example">
        <div className="max-w-md">
          <p className="text-3xl font-extrabold tracking-tight leading-tight">
            “How long do I have to return it?”
          </p>
          <div className="mt-8 bg-card rounded-sm shadow-lg px-9 py-10 leading-loose">
            <p className="font-bold mb-3">Store policy, page 3</p>
            <p className="text-muted">
              Keep your receipt with the original packaging.{' '}
              <span className="marker marker-draw">Items can be returned within 30 days of delivery.</span>{' '}
              Refunds go back to the card you paid with.
            </p>
          </div>
          <p className="mt-6 text-muted">Ask in your own words. See exactly where the answer came from.</p>
        </div>
      </aside>
    </div>
  )
}
