import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)

// সব সার্ভার কল এই একটা ফাংশন দিয়ে যায়
export async function api(action, body = {}) {
  const { data, error } = await supabase.functions.invoke('api', { body: { action, ...body } })
  if (error) return { ok: false, status: error.context?.status ?? 0 }
  return data
}

// ফোন নম্বর ও লিংক স্টার হয়ে যাবে
const BN = '০১২৩৪৫৬৭৮৯'
const toAscii = (s) => s.replace(/[০-৯]/g, (c) => String(BN.indexOf(c)))

const PHONE = /\+?\d(?:[\s\-().]*\d){7,}/g
const LINK = /(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|net|org|me|bd|io|co|app|link|xyz|info|gl|ly)\b\S*/gi

export function maskContacts(text) {
  const a = toAscii(text)
  const out = text.split('')
  for (const re of [PHONE, LINK]) {
    re.lastIndex = 0
    for (const m of a.matchAll(re)) {
      for (let i = m.index; i < m.index + m[0].length; i++) if (!/\s/.test(out[i])) out[i] = '*'
    }
  }
  return out.join('')
}