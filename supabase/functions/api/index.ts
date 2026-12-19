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
    const { action, student_id, token } = await req.json()

    if (action === 'verify') {
      const id = String(student_id ?? '').trim().toUpperCase().slice(0, 40)
      if (!id) return json({ ok: false })
      const { data: st } = await db.from('students').select('student_id').eq('student_id', id).eq('active', true).maybeSingle()
      if (!st) return json({ ok: false })
      await db.from('sessions').delete().eq('student_id', id)
      const { data: s, error } = await db.from('sessions').insert({ student_id: id }).select('token').single()
      if (error) return json({ ok: false }, 500)
      return json({ ok: true, token: s.token, online: await online() })
    }

    if (action === 'find') {
      const { data, error } = await db.rpc('find_match', { p_token: token })
      if (error) return json({ ok: false, reason: 'bad_token' }, 401)
      return json({ ok: true, room: data, online: await online() })
    }

    if (action === 'leave') {
      await db.rpc('leave_all', { p_token: token })
      return json({ ok: true })
    }

    return json({ ok: false }, 400)
  } catch {
    return json({ ok: false }, 400)
  }
})