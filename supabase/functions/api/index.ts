import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })

const cleanId = (value: unknown) => String(value ?? '').trim().toUpperCase()
const cleanAnswer = (value: unknown) =>
  String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

const PRINCIPAL_ANSWER = 'Dr. Md. Hefzur Rahman'
const VP_ANSWER = 'Moynul Islam'

async function online() {
  const since = new Date(Date.now() - 30_000).toISOString()
  const { count } = await db
    .from('sessions')
    .select('*', { count: 'exact', head: true })
    .gte('last_seen', since)

  return count ?? 0
}

async function createSession(studentId: string) {
  const { data, error } = await db
    .from('sessions')
    .insert({ student_id: studentId })
    .select('token')
    .single()

  if (error || !data) return null
  return data.token as string
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors })
  }

  if (req.method !== 'POST') return json({ ok: false }, 405)

  try {
    const body = await req.json()
    const { action, student_id, challenge_id, question, answer, token, room, reason, messages } = body

        if (action === 'lookup') {
      const id = cleanId(student_id)

      if (!/^[A-Z0-9/_-]{4,20}$/.test(id)) {
        return json({ ok: false, reason: 'invalid' })
      }

      let { data: student, error } = await db
        .from('students')
        .select('student_id, status, active, quiz_required')
        .eq('student_id', id)
        .maybeSingle()

      if (error) return json({ ok: false }, 500)

      if (student && !student.active) {
        return json({ ok: false, reason: 'inactive' })
      }

      if (
        student &&
        student.status === 'approved' &&
        student.quiz_required === false
      ) {
        const sessionToken = await createSession(id)
        if (!sessionToken) return json({ ok: false }, 500)

        return json({
          ok: true,
          bypass: true,
          token: sessionToken,
          online: await online(),
        })
      }

      if (!student) {
        const { data: created, error: insertError } = await db
          .from('students')
          .insert({ student_id: id, quiz_required: true })
          .select('student_id, status, active, quiz_required')
          .single()

        if (insertError || !created) {
          return json({ ok: false }, 500)
        }
      }

      return json({ ok: true, needs_consent: true })
    }
    // Existing approved members bypass the new quiz.
    // New members are saved automatically and must complete the quiz.
     if (action === 'begin') {
      const id = cleanId(student_id)

      if (!/^[A-Z0-9/_-]{4,20}$/.test(id)) {
        return json({ ok: false, reason: 'invalid' })
      }

      let { data: student, error: lookupError } = await db
        .from('students')
        .select('student_id, status, active, quiz_required')
        .eq('student_id', id)
        .maybeSingle()

      if (lookupError) return json({ ok: false }, 500)

      if (!student) {
        const { data: created, error } = await db
          .from('students')
          .insert({ student_id: id, quiz_required: true })
          .select('student_id, status, active, quiz_required')
          .single()

        if (error || !created) return json({ ok: false }, 500)
        student = created
      }

      if (!student.active) {
        return json({ ok: false, reason: 'inactive' })
      }

      // Existing approved members bypass confirmations and quiz.
      if (student.status === 'approved' && student.quiz_required === false) {
        const sessionToken = await createSession(id)
        if (!sessionToken) return json({ ok: false }, 500)

        return json({
          ok: true,
          bypass: true,
          token: sessionToken,
          online: await online(),
        })
      }

      // New members must accept both confirmations.
      if (body.terms_accepted !== true || body.age_confirmed !== true) {
        return json({ ok: false, reason: 'confirmations_required' })
      }

      if (student.quiz_required !== true) {
        const { error } = await db
          .from('students')
          .update({ quiz_required: true })
          .eq('student_id', id)

        if (error) return json({ ok: false }, 500)
      }

      const { data: challenge, error } = await db
        .from('entry_checks')
        .insert({
          student_id: id,
          terms_accepted: true,
          age_confirmed: true,
        })
        .select('challenge_id')
        .single()

      if (error || !challenge) return json({ ok: false }, 500)

      return json({
        ok: true,
        bypass: false,
        challenge_id: challenge.challenge_id,
      })
    }
    // Check one quiz answer. The correct answers are only checked on the server.
    if (action === 'answer') {
      const id = String(challenge_id ?? '')
      const q = Number(question)

      if (!id || (q !== 1 && q !== 2)) {
        return json({ ok: false, reason: 'invalid' })
      }

      const { data: check, error } = await db
        .from('entry_checks')
        .select('student_id, q1_passed, q2_passed, expires_at')
        .eq('challenge_id', id)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle()

      if (error || !check) {
        return json({ ok: false, reason: 'expired' }, 400)
      }

      if (q === 2 && !check.q1_passed) {
        return json({ ok: false, reason: 'answer_q1_first' }, 400)
      }

      if (q === 1 && check.q1_passed) {
        return json({ ok: true, correct: true, next: 2 })
      }

      if (q === 2 && check.q2_passed) {
        return json({ ok: false, reason: 'already_completed' }, 400)
      }

      const expected = q === 1 ? PRINCIPAL_ANSWER : VP_ANSWER
      const correct = cleanAnswer(answer) === cleanAnswer(expected)

      if (!correct) {
        return json({ ok: true, correct: false })
      }

      if (q === 1) {
        const { error: updateError } = await db
          .from('entry_checks')
          .update({ q1_passed: true })
          .eq('challenge_id', id)

        if (updateError) return json({ ok: false }, 500)

        return json({ ok: true, correct: true, next: 2 })
      }

      const { data: student, error: studentError } = await db
        .from('students')
        .select('active')
        .eq('student_id', check.student_id)
        .maybeSingle()

      if (studentError || !student?.active) {
        return json({ ok: false, reason: 'inactive' }, 403)
      }

      const sessionToken = await createSession(check.student_id)
      if (!sessionToken) return json({ ok: false }, 500)

      const { error: studentUpdateError } = await db
        .from('students')
        .update({ quiz_required: false })
        .eq('student_id', check.student_id)

      const { error: checkUpdateError } = await db
        .from('entry_checks')
        .update({ q2_passed: true, session_token: sessionToken })
        .eq('challenge_id', id)

      if (studentUpdateError || checkUpdateError) {
        await db.from('sessions').delete().eq('token', sessionToken)
        return json({ ok: false }, 500)
      }

      return json({
        ok: true,
        correct: true,
        complete: true,
        token: sessionToken,
        online: await online(),
      })
    }

         // Validate an existing browser session after refresh.
    if (action === 'resume') {
      if (!token) return json({ ok: false }, 401)

      const { data: session, error: sessionError } = await db
        .from('sessions')
        .select('student_id')
        .eq('token', token)
        .maybeSingle()

      if (sessionError || !session) {
        return json({ ok: false }, 401)
      }

      const { data: student, error: studentError } = await db
        .from('students')
        .select('active, quiz_required')
        .eq('student_id', session.student_id)
        .maybeSingle()

      if (studentError || !student?.active || student.quiz_required) {
        return json({ ok: false }, 401)
      }

      await db
        .from('sessions')
        .update({ last_seen: new Date().toISOString() })
        .eq('token', token)

      return json({
        ok: true,
        token,
        online: await online(),
      })
    }
    // A valid session is required before matchmaking.
    if (action === 'find') {
      const { data: session } = await db
        .from('sessions')
        .select('student_id')
        .eq('token', token)
        .maybeSingle()

      if (!session) return json({ ok: false, reason: 'bad_token' }, 401)

      const { data: student } = await db
        .from('students')
        .select('active, quiz_required')
        .eq('student_id', session.student_id)
        .maybeSingle()

      if (!student?.active || student.quiz_required) {
        return json({ ok: false, reason: 'bad_token' }, 401)
      }

      await db.from('sessions').update({ last_seen: new Date().toISOString() }).eq('token', token)

      const { data, error } = await db.rpc('find_match', { p_token: token })
      if (error) return json({ ok: false, reason: 'bad_token' }, 401)

      return json({ ok: true, room: data, online: await online() })
    }

    if (action === 'leave') {
      if (!token) return json({ ok: false }, 400)
      await db.rpc('leave_all', { p_token: token })
      return json({ ok: true })
    }

    if (action === 'report') {
      const { data: me } = await db
        .from('sessions')
        .select('student_id')
        .eq('token', token)
        .maybeSingle()

      if (!me) return json({ ok: false }, 401)

      const { data: rm } = await db
        .from('rooms')
        .select('a, b')
        .eq('id', room)
        .maybeSingle()

      if (!rm || (rm.a !== token && rm.b !== token)) {
        return json({ ok: false }, 400)
      }

      const other = rm.a === token ? rm.b : rm.a
      const { data: ot } = await db
        .from('sessions')
        .select('student_id')
        .eq('token', other)
        .maybeSingle()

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
  } catch (error) {
    console.error('API ERROR:', error)

    return json({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }, 500)
  }
})
