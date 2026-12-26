import { useRef, useState } from 'react'

export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢']

// Long press (or right click) = react. Swipe toward the middle = reply.
export default function Bubble({ m, open, onOpen, onReact, onReply }) {
  const [dx, setDx] = useState(0)
  const drag = useRef(null)
  const timer = useRef(null)
  const dir = m.me ? -1 : 1

  const down = (e) => {
    if (e.button !== 0) return
    drag.current = { x: e.clientX, y: e.clientY, dx: 0 }
    timer.current = setTimeout(() => {
      drag.current = null
      navigator.vibrate?.(15)
      onOpen(m.id)
    }, 450)
  }

  const move = (e) => {
    const d = drag.current
    if (!d) return
    const x = e.clientX - d.x
    if (Math.hypot(x, e.clientY - d.y) > 8) clearTimeout(timer.current)
    if (Math.abs(x) > 8 && Math.abs(x) > Math.abs(e.clientY - d.y)) {
      e.currentTarget.setPointerCapture(e.pointerId)
      d.dx = Math.min(Math.max(x * dir, 0), 80)
      setDx(d.dx * dir)
    }
  }

  const end = (e) => {
    clearTimeout(timer.current)
    if (e.type === 'pointerup' && drag.current?.dx >= 50) onReply(m)
    drag.current = null
    setDx(0)
  }

  const reactions = Object.values(m.reactions ?? {}).filter(Boolean)

  return (
    <div className={'row ' + (m.me ? 'me' : 'them')} onClick={(e) => e.stopPropagation()}>
      {open && (
        <div className="react-bar">
          {REACTIONS.map((r) => (
            <button key={r} type="button" className={m.reactions?.me === r ? 'on' : ''} onClick={() => onReact(m, r)}>
              {r}
            </button>
          ))}
        </div>
      )}
      <div className="swipe" style={{ transform: `translateX(${dx}px)` }}>
        {Math.abs(dx) >= 50 && <span className="reply-icon">↩</span>}
        <div
          className={'bubble ' + (m.me ? 'me' : 'them')}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onContextMenu={(e) => {
            e.preventDefault()
            onOpen(m.id)
          }}
        >
          {m.reply && <div className="quote">{m.reply.text}</div>}
          {m.text}
        </div>
      </div>
      {reactions.length > 0 && <div className="reacted">{reactions.join(' ')}</div>}
    </div>
  )
} 