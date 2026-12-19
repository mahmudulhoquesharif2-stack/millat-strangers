import { useEffect, useRef, useState } from 'react'
import { api, supabase, maskContacts } from './lib.js'

const KEY = 'millat-strangers-token'
const store = import.meta.env.DEV ? sessionStorage : localStorage

// কতজন অনলাইন: Supabase Presence দিয়ে গোনা হয়
function useOnline(token) {
  const [n, setN] = useState(0)
  useEffect(() => {
    const key = token || 'v-' + Math.random().toString(36).slice(2)
    const ch = supabase.channel('lobby', { config: { presence: { key } } })
    ch.on('presence', { event: 'sync' }, () => {
      setN(Object.keys(ch.presenceState()).length)
    })
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED' && token) ch.track({ t: Date.now() })
    })
    return () => {
      supabase.removeChannel(ch)
    }
  }, [token])
  return n
}

function Online({ n }) {
  return (
    <p className="online">
      <span className="dot" /> {n} online
    </p>
  )
}

export default function App() {
  const [token, setToken] = useState(() => store.getItem(KEY))
  const [view, setView] = useState('home')
  const online = useOnline(token)

  const logout = () => {
    store.removeItem(KEY)
    setToken(null)
  }

  if (view === 'home') return <Home online={online} onStart={() => setView('app')} />

  if (!token)
    return (
          <Gate
        online={online}
        onHome={() => setView('home')}
        onOk={(t) => {
          store.setItem(KEY, t)
          setToken(t)
        }}
      />
    )

  return <Finder token={token} online={online} onLogout={logout} onHome={() => setView('home')} />
}

function Home({ online, onStart }) {
  return (
    <main className="home">
      <a
        className="home-creator"
        href="https://www.facebook.com/m.hafiz.sharif"
        target="_blank"
        rel="noopener noreferrer"
      >
        <img src="/sharif.jpg" alt="" />
        <span>About the creator</span>
      </a>
      <div className="home-card">
        <img className="home-logo" src="/logo.png" alt="Logo" />
        <h1>Millat Strangers</h1>
        <Online n={online} />
        <p className="lead">A private place to talk with a random student from our institute.</p>
        <ul className="home-points">
          <li>Only verified students can enter</li>
          <li>No account or sign-up, just your student ID</li>
          <li>Anonymous one-to-one chat</li>
          <li>Phone numbers and links are hidden automatically</li>
        </ul>
        <button className="btn primary" onClick={onStart}>
          Start chatting
        </button>
        <p className="muted small">Your ID is used only to verify you. Chats are not saved.</p>
      </div>
    </main>
  )
}

function Shell({ children }) {
  return (
    <main className="shell">
      <div className="card">{children}</div>
    </main>
  )
}

function Gate({ onOk, online, onHome }) {
  const [id, setId] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
    const [info, setInfo] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    if (!id.trim() || busy) return
    setBusy(true)
    setErr('')
    setInfo('')
    const r = await api('verify', { student_id: id })
    setBusy(false)
    if (r.ok) onOk(r.token)
    else if (r.reason === 'pending')
      setInfo('Your request is submitted. We verify every ID manually. Please check back later.')
    else if (r.reason === 'rejected') setErr('This ID could not be verified.')
    else if (r.reason === 'invalid') setErr('Please enter a valid student ID.')
    else setErr('Something went wrong. Please try again.')
  }

  return (
    <Shell>
      <h1>Millat Strangers</h1>
      <Online n={online} />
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
                {info && <p className="muted">{info}</p>}
        {err && <p className="error">{err}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Checking…' : 'Continue'}
        </button>
            </form>
      <button className="link" onClick={onHome}>
        Back to home
      </button>
    </Shell>
  )
}

function Finder({ token, online, onLogout, onHome }) {
  const [room, setRoom] = useState(null)
  const [idle, setIdle] = useState(false)

  useEffect(() => {
    if (room || idle) return
    let stop = false

    const tick = async () => {
      const r = await api('find', { token })
      if (stop) return
      if (!r.ok) {
        if (r.status === 401) onLogout()
        return
      }
      if (r.room) setRoom(r.room)
    }

    tick()
    const timer = setInterval(tick, 2000)
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [token, room, idle])

  const cancel = async () => {
    await api('leave', { token })
    setIdle(true)
  }
    const goHome = async () => {
    await api('leave', { token })
    onHome()
  }

   if (room) return <Chat room={room} token={token} online={online} onNew={() => setRoom(null)} onHome={onHome} />

  if (idle)
    return (
      <Shell>
        <h1>Millat Strangers</h1>
        <Online n={online} />
        <p className="lead">Ready to meet someone new?</p>
        <button className="btn primary" onClick={() => setIdle(false)}>
          Start chatting
        </button>
        <button className="link" onClick={onLogout}>
          Use a different ID
        </button>
                <button className="link" onClick={goHome}>
          Home
        </button>
      </Shell>
    )

  return (
    <Shell>
      <h1>Looking for someone…</h1>
      <Online n={online} />
      <p className="lead">
        <span className="pulse" /> Waiting for another student
      </p>
      <button className="link" onClick={cancel}>
        Cancel
      </button>
            <button className="link" onClick={goHome}>
        Home
      </button>
    </Shell>
  )
}

function Chat({ room, token, online, onNew, onHome }) {
  const [msgs, setMsgs] = useState([])
  const [text, setText] = useState('')
  const [ready, setReady] = useState(false)
  const [typing, setTyping] = useState(false)
  const [left, setLeft] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [reported, setReported] = useState(false)
  const [reportMsg, setReportMsg] = useState('')
  const chRef = useRef(null)
  const endRef = useRef(null)
  const typingTimer = useRef(null)
  const lastTypingSent = useRef(0)
    const [sure, setSure] = useState(false)
  const sureTimer = useRef(null)

  useEffect(() => {
    const ch = supabase.channel('room:' + room, { config: { broadcast: { self: false } } })

    ch.on('broadcast', { event: 'msg' }, ({ payload }) => {
      setTyping(false)
      setMsgs((m) => [...m, { me: false, text: maskContacts(String(payload.text ?? '')) }])
    })
    ch.on('broadcast', { event: 'typing' }, () => {
      setTyping(true)
      clearTimeout(typingTimer.current)
      typingTimer.current = setTimeout(() => setTyping(false), 2500)
    })
    ch.on('broadcast', { event: 'left' }, () => setLeft(true))

    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') setReady(true)
    })
    chRef.current = ch

    return () => {
      clearTimeout(typingTimer.current)
      supabase.removeChannel(ch)
    }
  }, [room])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs, typing, reported])

  const send = (e) => {
    e.preventDefault()
    const clean = maskContacts(text.trim()).slice(0, 500)
    if (!clean || !ready || left) return
    chRef.current.send({ type: 'broadcast', event: 'msg', payload: { text: clean } })
    setMsgs((m) => [...m, { me: true, text: clean }])
    setText('')
  }

  const onType = (e) => {
    setText(e.target.value)
    const now = Date.now()
    if (ready && !left && now - lastTypingSent.current > 1500) {
      lastTypingSent.current = now
      chRef.current.send({ type: 'broadcast', event: 'typing', payload: {} })
    }
  }

  const leave = async () => {
    await chRef.current?.send({ type: 'broadcast', event: 'left', payload: {} })
    await api('leave', { token })
    onNew()
  }
    const onNext = () => {
    if (!sure) {
      setSure(true)
      clearTimeout(sureTimer.current)
      sureTimer.current = setTimeout(() => setSure(false), 3000)
      return
    }
    clearTimeout(sureTimer.current)
    setSure(false)
    leave()
  }

  const findNew = async () => {
    await api('leave', { token })
    onNew()
  }
    const home = async () => {
          const report = async (reason) => {
    setReportMsg('Sending report…')
    const r = await api('report', { token, room, reason, messages: msgs.slice(-30) })
    if (r.ok) {
      setReportMsg('')
      setReporting(false)
      setReported(true)
    } else {
      setReportMsg('Could not send (code ' + (r.status ?? 'unknown') + '). Please try again.')
    }
  }
    await chRef.current?.send({ type: 'broadcast', event: 'left', payload: {} })
    await api('leave', { token })
    onHome()
  }
    const report = async (reason) => {
    setReportMsg('Sending report…')
    const r = await api('report', { token, room, reason, messages: msgs.slice(-30) })
    if (r.ok) {
      setReportMsg('')
      setReporting(false)
      setReported(true)
    } else {
      setReportMsg('Could not send (code ' + (r.status ?? 'unknown') + '). Please try again.')
    }
  }

  return (
    <main className="chat">
           <header className="chat-top">
        <div className="brand">
                    <button className="home-btn" onClick={home} aria-label="Home" title="Home">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 11.5 12 4l9 7.5" />
              <path d="M5.5 10v9.5h13V10" />
            </svg>
          </button>
          <img className="brand-logo" src="/logo.png" alt="" />
          <div className="brand-text">
            <strong>Millat Strangers</strong>
            <Online n={online} />
          </div>
        </div>
        <div className="top-actions">
          <a
            className="creator"
            href="https://www.facebook.com/m.hafiz.sharif"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="About the creator"
          >
            <img src="/sharif.jpg" alt="" />
            <span>About the creator</span>
          </a>
          <button className={'next' + (sure ? ' sure' : '')} onClick={onNext}>
            {sure ? 'Sure?' : 'Next'}
          </button>
        </div>
      </header>

      <div className="chat-body">
        <p className="notice">You are now chatting with a Millatian.</p>
        {msgs.map((m, i) => (
          <div key={i} className={'bubble ' + (m.me ? 'me' : 'them')}>{m.text}</div>
        ))}
        {typing && !left && <p className="notice">Stranger is typing…</p>}
                {reported && <p className="notice">Report sent. Thank you.</p>}
        <div ref={endRef} />
      </div>

      <form className="chat-bar" onSubmit={send}>
                <button type="button" className="flag-btn" onClick={() => setReporting(true)} aria-label="Report" title="Report">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 21V4" />
            <path d="M5 4h11l-2 4 2 4H5" />
          </svg>
        </button>
        <input
          className="field"
          value={text}
          onChange={onType}
          placeholder={left ? 'Chat ended' : ready ? 'Type a message…' : 'Connecting…'}
          disabled={!ready || left}
          maxLength={500}
          autoComplete="off"
        />
        <button className="btn primary send" disabled={!ready || left || !text.trim()}>Send</button>
      </form>

      {left && (
        <div className="popup">
          <div className="popup-card">
            <p className="popup-title">Stranger left the chat.</p>
            <button className="btn primary" onClick={findNew}>Find someone new</button>
                        <button className="link" onClick={() => setReporting(true)}>Report</button>
          </div>
        </div>
      )}
            {reporting && (
        <div className="popup" onClick={() => setReporting(false)}>
          <div className="popup-card" onClick={(e) => e.stopPropagation()}>
            <p className="popup-title">Report this stranger</p>
            <p className="muted small">The last messages of this chat will be sent to the admin.</p>
                        {reportMsg && <p className="error">{reportMsg}</p>}
            {[
              'Asking for phone number or social media',
              'Harassment or abuse',
              'Sexual or inappropriate content',
              'Spam',
              'Other',
            ].map((r) => (
              <button key={r} className="btn" onClick={() => report(r)}>
                {r}
              </button>
            ))}
            <button className="link" onClick={() => setReporting(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
       
    </main>
  )
}