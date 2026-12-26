import { useState } from 'react'
import { createPortal } from 'react-dom'

export default function DevButton({ className }) {
  const [open, setOpen] = useState(false)
  const [paid, setPaid] = useState(false)
  const close = () => {
    setOpen(false)
    setPaid(false)
  }

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <span>About the developer</span>
      </button>
      {open &&
        createPortal(
          <div className="popup dev-popup" onClick={close}>
            <div className="popup-card" role="dialog" onClick={(e) => e.stopPropagation()}>
              <p className="popup-title">Data is not loading... 😜</p>
              <p>
                {paid
                  ? "Just kidding! No money needed. He's still a mystery 🤫😂"
                  : 'To know about him, pay money first! 😂😂😂'}
              </p>
              {!paid && (
                <button type="button" className="btn primary" onClick={() => setPaid(true)}>
                  Pay Now 💸
                </button>
              )}
              <button type="button" className="btn" onClick={close}>
                Close
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}