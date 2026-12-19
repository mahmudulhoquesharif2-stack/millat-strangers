import { useState } from 'react'
import { api } from './lib.js'

const KEY = 'millat-strangers-token'

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(KEY))

  if (!token)
    return (
      <Gate
        onOk={(t) => {
          sessionStorage.setItem(KEY, t)
          setToken(t)
        }}
      />
    )

  return (
    <Shell>
      <h1>Millat Strangers</h1>
      <p className="lead">ID verified. Chat coming next.</p>
      <button
        className="link"
        onClick={() => {
          sessionStorage.removeItem(KEY)
          setToken(null)
        }}
      >
        Use a different ID
      </button>
    </Shell>
  )
}

function Shell({ children }) {
  return (
    <main className="shell">
      <div className="card">{children}</div>
    </main>
  )
}

function Gate({ onOk }) {
  const [id, setId] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!id.trim() || busy) return
    setBusy(true)
    setErr('')
    const r = await api('verify', { student_id: id })
    setBusy(false)
    if (r.ok) onOk(r.token)
    else setErr('This ID is not on the student list. Check the number and try again.')
  }

  return (
    <Shell>
      <h1>Millat Strangers</h1>
      <p className="lead">Enter your student ID to continue.</p>
      <form onSubmit={submit}>
        <input
          className="field"
          value={id}
          onChange={(e) => setId(e.target.value)}
          placeholder="Student ID"
          autoFocus
          autoComplete="off"
        />
        {err && <p className="error">{err}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Checking…' : 'Continue'}
        </button>
      </form>
    </Shell>
  )
}