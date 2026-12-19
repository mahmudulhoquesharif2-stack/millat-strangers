import { useEffect, useState } from 'react'
import { api } from './lib.js'

const KEY = 'millat-strangers-token'

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(KEY))

  const logout = () => {
    sessionStorage.removeItem(KEY)
    setToken(null)
  }

  if (!token)
    return (
      <Gate
        onOk={(t) => {
          sessionStorage.setItem(KEY, t)
          setToken(t)
        }}
      />
    )

  return <Finder token={token} onLogout={logout} />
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

function Finder({ token, onLogout }) {
  const [room, setRoom] = useState(null)
  const [online, setOnline] = useState(0)

  useEffect(() => {
    if (room) return
    let stop = false

    const tick = async () => {
      const r = await api('find', { token })
      if (stop) return
      if (!r.ok) {
        if (r.status === 401) onLogout()
        return
      }
      setOnline(r.online)
      if (r.room) setRoom(r.room)
    }

    tick()
    const timer = setInterval(tick, 2000)
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [room, token])

  const cancel = async () => {
    await api('leave', { token })
    onLogout()
  }

  if (room)
    return (
      <Shell>
        <h1>Matched!</h1>
        <p className="lead">You are now connected with a stranger.</p>
        <p className="muted">Room: {room.slice(0, 8)}</p>
        <p className="muted">Chat comes in the next step.</p>
      </Shell>
    )

  return (
    <Shell>
      <h1>Looking for someone…</h1>
      <p className="lead">
        <span className="pulse" /> Waiting for another student
      </p>
      <p className="muted">{online} online</p>
      <button className="link" onClick={cancel}>
        Cancel
      </button>
    </Shell>
  )
}