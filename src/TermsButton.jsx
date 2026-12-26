import { useState } from 'react'
import { createPortal } from 'react-dom'

const sections = [
  ['Who can use this', 'You must be 18 or older. You may be matched with a student of any campus, male or female.'],
  ['Rules', 'No harassment, threats, hate speech, sexual content, scams or sharing of other people\'s private information.'],
  ['Stay safe', 'You are chatting with strangers. Do not share your phone number, address, passwords or private photos.'],
  ['What we store', 'A random anonymous ID, your chosen section, account status, consent and entry quiz records, and session activity.'],
  ['Chats and reports', 'Chats are not saved as chat history in our database. If a user reports a chat, up to the last 30 messages are saved with the report for review.'],
  ['Enforcement', 'Access may be blocked if these rules are broken.'],
  ['Contact', 'For questions or data removal requests, contact the site administrator.'],
]

export default function TermsButton() {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        style={{ display: 'block', margin: '14px auto 0', padding: '10px 18px', borderRadius: 12, border: '1px solid #9ab3ab', background: 'transparent', color: '#2f5146', cursor: 'pointer' }}>
        Terms &amp; Privacy Policy
      </button>
      {open && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(48,66,60,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: '#cbd8d3', color: '#0c0f0e', borderRadius: 16, padding: 24, maxWidth: 480, maxHeight: '80vh', overflowY: 'auto', textAlign: 'left', lineHeight: 1.5 }}>
            <h2>Terms &amp; Privacy Policy</h2>
            {sections.map(([title, text]) => (
              <div key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
            <button type="button" onClick={() => setOpen(false)}
              style={{ width: '100%', padding: 12, border: 0, borderRadius: 12, background: '#3f665a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Close
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}