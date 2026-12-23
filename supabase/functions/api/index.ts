import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
async function online() {
  const since = new Date(Date.now() - 30_000).toISOString()
  const { count } = await db.from('sessions').select('*', { count: 'exact', head: true }).gte('last_seen', since)
  return count ?? 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { action, student_id, token, room, reason, messages, challenge, age_confirmed, terms_accepted, question, answer } = await req.json()

    if (action === 'verify') {
      const id = String(student_id ?? '').trim().toUpperCase()
      if (!/^[A-Z0-9\/_-]{4,20}$/.test(id)) return json({ ok: false, reason: 'invalid' })
      const { error } = await db.from('students').upsert({ student_id: id, note: 'self-registered' }, { onConflict: 'student_id', ignoreDuplicates: true })
      if (error) return json({ ok: false }, 500)
      return json({ ok: true })
    }

    if (action === 'begin_gate') {
      const id = String(student_id ?? '').trim().toUpperCase()
      if (!/^[A-Z0-9\/_-]{4,20}$/.test(id) || age_confirmed !== true || terms_accepted !== true) return json({ ok: false }, 400)
      const { data: student } = await db.from('students').select('student_id').eq('student_id', id).maybeSingle()
      if (!student) return json({ ok: false }, 400)
      await db.from('entry_checks').delete().eq('student_id', id).lt('expires_at', new Date().toISOString())
      const { data, error } = await db.from('entry_checks').insert({ student_id: id, terms_accepted: true, age_confirmed: true }).select('challenge_id').single()
      if (error) return json({ ok: false }, 500)
      return json({ ok: true, challenge: data.challenge_id })
    }

    if (action === 'answer') {
      const { data: gate } = await db.from('entry_checks').select('*').eq('challenge_id', challenge).gt('expires_at', new Date().toISOString()).is('session_token', null).maybeSingle()
      if (!gate || !gate.terms_accepted || !gate.age_confirmed) return json({ ok: false, reason: 'expired' }, 400)
      if (question === 'q1') {
        if (answer !== 'hefzur') return json({ ok: false, reason: 'incorrect' })
        const { error } = await db.from('entry_checks').update({ q1_passed: true }).eq('challenge_id', challenge)
        if (error) return json({ ok: false }, 500)
        return json({ ok: true })
      }
      if (question === 'q2') {
        if (!gate.q1_passed) return json({ ok: false }, 400)
        if (answer !== 'moynul') return json({ ok: false, reason: 'incorrect' })
        const { error } = await db.from('entry_checks').update({ q2_passed: true }).eq('challenge_id', challenge)
        if (error) return json({ ok: false }, 500)
        return json({ ok: true })
      }
      return json({ ok: false }, 400)
    }

    if (action === 'start') {
      const { data: gate } = await db.from('entry_checks').select('student_id, q1_passed, q2_passed, terms_accepted, age_confirmed').eq('challenge_id', challenge).gt('expires_at', new Date().toISOString()).is('session_token', null).maybeSingle()
      if (!gate || !gate.q1_passed || !gate.q2_passed || !gate.terms_accepted || !gate.age_confirmed) return json({ ok: false }, 403)
      await db.from('sessions').delete().eq('student_id', gate.student_id)
      const { data: s, error } = await db.from('sessions').insert({ student_id: gate.student_id }).select('token').single()
      if (error) return json({ ok: false }, 500)
      const { error: linkError } = await db.from('entry_checks').update({ session_token: s.token }).eq('challenge_id', challenge).is('session_token', null)
      if (linkError) { await db.from('sessions').delete().eq('token', s.token); return json({ ok: false }, 500) }
      return json({ ok: true, token: s.token, online: await online() })
    }

    if (action === 'find') {
      const { data: ses } = await db.from('sessions').select('student_id').eq('token', token).maybeSingle()
      const { data: gate } = await db.from('entry_checks').select('challenge_id').eq('session_token', token).gt('expires_at', new Date().toISOString()).maybeSingle()
      if (!ses || !gate) return json({ ok: false, reason: 'bad_token' }, 401)
      const { data, error } = await db.rpc('find_match', { p_token: token })
      if (error) return json({ ok: false, reason: 'bad_token' }, 401)
      return json({ ok: true, room: data, online: await online() })
    }

    if (action === 'leave') {
      await db.rpc('leave_all', { p_token: token })
      return json({ ok: true })
    }

    if (action === 'report') {
      const { data: me } = await db.from('sessions').select('student_id').eq('token', token).maybeSingle()
      if (!me) return json({ ok: false }, 401)
      const { data: rm } = await db.from('rooms').select('a, b').eq('id', room).maybeSingle()
      if (!rm || (rm.a !== token && rm.b !== token)) return json({ ok: false }, 400)
      const other = rm.a === token ? rm.b : rm.a
      const { data: ot } = await db.from('sessions').select('student_id').eq('token', other).maybeSingle()
      const msgs = (Array.isArray(messages) ? messages : []).slice(-30).map((m) => ({ who: m?.me ? 'reporter' : 'reported', text: String(m?.text ?? '').slice(0, 500) }))
      const { error } = await db.from('reports').insert({ room_id: room, reporter_id: me.student_id, reported_id: ot?.student_id ?? null, reason: String(reason ?? '').slice(0, 100), messages: msgs })
      if (error && error.code !== '23505') return json({ ok: false }, 500)
      return json({ ok: true })
    }
    return json({ ok: false }, 400)
  } catch {
    return json({ ok: false }, 400)
  }
})
