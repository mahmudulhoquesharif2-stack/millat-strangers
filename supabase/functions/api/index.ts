import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function online() {
  const since = new Date(Date.now() - 30_000).toISOString()
  const { count } = await db.from('sessions').select('*', { count: 'exact', head: true }).gte('last_seen', since)
  return count ?? 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
        const { action, student_id, token, room, reason, messages } = await req.json()

       if (action === 'verify') {
      const id = String(student_id ?? '').trim().toUpperCase()
      if (!/^[A-Z0-9\/_-]{4,20}$/.test(id)) return json({ ok: false, reason: 'invalid' })

      const { data: st } = await db.from('students').select('status, active').eq('student_id', id).maybeSingle()

      if (!st) {
        await db.from('students').insert({
          student_id: id,
          status: 'pending',
          requested_at: new Date().toISOString(),
          note: 'self-requested',
        })
        return json({ ok: false, reason: 'pending' })
      }
      if (st.status === 'pending') return json({ ok: false, reason: 'pending' })
      if (st.status === 'rejected' || !st.active) return json({ ok: false, reason: 'rejected' })

      await db.from('sessions').delete().eq('student_id', id)
      const { data: s, error } = await db.from('sessions').insert({ student_id: id }).select('token').single()
      if (error) return json({ ok: false }, 500)
      return json({ ok: true, token: s.token, online: await online() })
    }

    if (action === 'find') {
            const { data: ses } = await db.from('sessions').select('students(status, active)').eq('token', token).maybeSingle()
      const stu = Array.isArray(ses?.students) ? ses?.students[0] : ses?.students
      if (!stu || stu.status !== 'approved' || !stu.active) return json({ ok: false, reason: 'bad_token' }, 401)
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
      const msgs = (Array.isArray(messages) ? messages : []).slice(-30).map((m) => ({
        who: m?.me ? 'reporter' : 'reported',
        text: String(m?.text ?? '').slice(0, 500),
      }))
      const { error } = await db.from('reports').insert({
        room_id: room,
        reporter_id: me.student_id,
        reported_id: ot?.student_id ?? null,
        reason: String(reason ?? '').slice(0, 100),
        messages: msgs,
      })
      if (error && error.code !== '23505') return json({ ok: false }, 500)
      return json({ ok: true })
    }

    return json({ ok: false }, 400)
  } catch {
    return json({ ok: false }, 400)
  }
})