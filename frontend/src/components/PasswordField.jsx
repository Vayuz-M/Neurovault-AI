import { useState } from 'react'

export default function PasswordField({ id = 'password', label = 'Password', hint, ...props }) {
  const [show, setShow] = useState(false)
  return (
    <div>
      <label htmlFor={id} className="block font-semibold mb-1.5">{label}</label>
      <div className="relative">
        <input id={id} type={show ? 'text' : 'password'} required className="field pr-20"
          aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
        <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute right-1 top-1/2 -translate-y-1/2 min-h-10 px-3 rounded-md font-semibold text-main hover:bg-soft">
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">{hint}</p>}
    </div>
  )
}
