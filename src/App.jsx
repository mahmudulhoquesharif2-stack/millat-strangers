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
          <li>Student ID + a short Millat knowledge check</li>
          <li>No account or sign-up, just your student ID</li>
          <li>Anonymous one-to-one chat</li>
          <li>Phone numbers and links are hidden automatically</li>
        </ul>
        <button className="btn primary" onClick={onStart}>
          Start chatting
        </button>
        <p className="muted small">Your ID is used to keep access fair. Chats are not saved.</p>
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
  const [step, setStep] = useState('id')
  const [challenge, setChallenge] = useState('')
  const [q1, setQ1] = useState('')
  const [q2, setQ2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [adult, setAdult] = useState(false)
  const [terms, setTerms] = useState(false)

  const run = async (fn) => {
    setBusy(true); setErr('')
    try { return await fn() } finally { setBusy(false) }
  }
  const submitId = async (e) => {
    e.preventDefault()
    if (!id.trim() || busy) return
    const r = await run(() => api('verify', { student_id: id }))
    if (r?.ok) setStep('terms')
    else setErr(r?.reason === 'invalid' ? 'Please enter a valid student ID.' : 'Could not save your ID. Please try again.')
  }
  const accept = async () => {
    if (!adult || !terms || busy) return
    const r = await run(() => api('begin_gate', { student_id: id, age_confirmed: adult, terms_accepted: terms }))
    if (r?.ok) { setChallenge(r.challenge); setStep('q1') }
    else setErr('Could not start the check. Please try again.')
  }
  const answer = async (question, choice) => {
    if (!choice || busy) return
    const r = await run(() => api('answer', { challenge, question, answer: choice }))
    if (!r?.ok) { setErr(r?.reason === 'incorrect' ? 'That answer is not correct. Please try again.' : 'This check expired. Please enter your ID again.'); return }
    if (question === 'q1') { setQ1(choice); setStep('q2') }
    else setQ2(choice)
    if (question === 'q2') {
      const done = await run(() => api('start', { challenge }))
      if (done?.ok) onOk(done.token)
      else setErr('Could not start chatting. Please try again.')
    }
  }

  return (
    <Shell>
      <h1>Millat Strangers</h1>
      <Online n={online} />
      {step === 'id' && <>
        <p className="lead">Enter your student ID to continue.</p>
        <form onSubmit={submitId}>
          <input className="field" value={id} onChange={(e) => setId(e.target.value)} placeholder="Student ID" autoFocus autoComplete="off" />
          {err && <p className="error">{err}</p>}
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Continue'}</button>
        </form>
      </>}
      {step === 'terms' && <>
        <h2>Terms &amp; Privacy</h2>
        <div className="policy">
          <p><strong>Use respectfully.</strong> Millat Strangers is for respectful, consensual conversations between students. Harassment, threats, sexual misconduct, spam, impersonation, and sharing another person's private information are not allowed.</p>
          <p><strong>Privacy.</strong> Your Student ID is stored to manage access and reports. Chat messages are exchanged live and are not stored as chat history. If you submit a report, the reason and recent messages you choose to report may be stored for moderation. Do not share sensitive personal information.</p>
          <p><strong>Limitations.</strong> Conversations are with strangers. The service cannot guarantee another user's identity, conduct, or the confidentiality of anything you choose to share.</p>
        </div>
        <label className="consent"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> I confirm that I am 18 years of age or older.</label>
        <label className="consent"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> I have read and agree to the Terms &amp; Privacy notice.</label>
        {err && <p className="error">{err}</p>}
        <button className="btn primary" disabled={busy || !adult || !terms} onClick={accept}>{busy ? 'Please wait…' : 'Start Chatting'}</button>
      </>}
      {step === 'q1' && <>
        <p className="muted small">Question 1 of 2</p>
        <h2>মিল্লাতের Tongi Section-এর বর্তমান Principal কে?</h2>
        {[
          ['fuad','Murtaza Hasan Fuad'],
          ['hefzur','Dr. Md. Hefzur Rahman'],
          ['moynul','Moynul Islam'],
          ['mamun','Abdullah Al Mamun'],
        ].map(([v,label]) => <label className={'quiz-option' + (q1 === v ? ' selected' : '')} key={v}><input type="radio" name="q1" checked={q1 === v} onChange={() => setQ1(v)} />{label}</label>)}
        {err && <p className="error">{err}</p>}
        <button className="btn primary" disabled={busy || !q1} onClick={() => answer('q1',q1)}>{busy ? 'Checking…' : 'Next'}</button>
      </>}
      {step === 'q2' && <>
        <p className="muted small">Question 2 of 2</p>
        <h2>মিল্লাতের বর্তমান VP কে?</h2>
        {[
          ['moynul','Moynul Islam'],
          ['hefzur','Dr. Md. Hefzur Rahman'],
          ['fuad','Murtaza Hasan Fuad'],
          ['mamun','Abdullah Al Mamun'],
        ].map(([v,label]) => <label className={'quiz-option' + (q2 === v ? ' selected' : '')} key={v}><input type="radio" name="q2" checked={q2 === v} onChange={() => setQ2(v)} />{label}</label>)}
        {err && <p className="error">{err}</p>}
        <button className="btn primary" disabled={busy || !q2} onClick={() => answer('q2',q2)}>{busy ? 'Checking…' : 'Continue'}</button>
      </>}
      <button className="link" onClick={onHome}>Back to home</button>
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