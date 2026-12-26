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

const cleanAnswer = (value: unknown) =>
  String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

// Entry questions per section. Answers never leave the server.
const SECTIONS = {
  TB: [
    { title: 'Tongi Section-এর বর্তমান প্রিন্সিপালের নাম কী?', options: ['Dr. Md. Habibur Rahman', 'Dr. Md. Mizanur Rahman', 'Dr. Md. Hefzur Rahman', 'Dr. Md. Anisur Rahman'], answer: 'Dr. Md. Hefzur Rahman' },
    { title: 'Tongi Section-এর বর্তমান VP কে?', options: ['Aminul Islam', 'Moynul Islam', 'Mofizul Islam', 'Nazrul Islam'], answer: 'Moynul Islam' },
  ],
  JB: [
    { title: 'যাত্রাবাড়ি শাখার বর্তমান প্রিন্সিপালের নাম কী?', options: ['Dr. Muhammad Abdur Rahman Madani', 'Dr. Muhammad Khalilur Rahman Madani', 'Dr. Muhammad Saifur Rahman Madani', 'Dr. Muhammad Habibur Rahman Madani'], answer: 'Dr. Muhammad Khalilur Rahman Madani' },
    { title: 'যাত্রাবাড়ি ছাত্র সংসদের বর্তমান VP কে?', options: ['Tanvir Ahmed', 'Touhid Ahmed', 'Tofayel Ahmed', 'Tareq Ahmed'], answer: 'Tofayel Ahmed' },
  ],
  MW: [
    { title: 'Matuail Women\'s Campus-এর বর্তমান প্রিন্সিপালের নাম কী?', options: ['Md. Mizanur Rahman', 'Md. Mahbubur Rahman', 'Md. Motiur Rahman', 'Md. Masudur Rahman'], answer: 'Md. Mizanur Rahman' },
  ],
  TG: [
    { title: 'Tongi Girls\' Campus-এর উপাধ্যক্ষের নাম কী?', options: ['মাওলানা মুহাম্মদ আব্দুল কুদ্দুস বিন নূর', 'মাওলানা মুহাম্মদ আব্দুল কাইয়ূম বিন নূর', 'মাওলানা মুহাম্মদ আব্দুল হাকিম বিন নূর', 'মাওলানা মুহাম্মদ আব্দুল মালেক বিন নূর'], answer: 'মাওলানা মুহাম্মদ আব্দুল কাইয়ূম বিন নূর' },
  ],
}

type Section = keyof typeof SECTIONS
const sectionOf = (id: string) => id.split('-')[0] as Section
const publicQuestions = (sec: Section) => SECTIONS[sec].map(({ title, options }) => ({ title, options }))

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
    const { action, challenge_id, question, answer, token, room, reason, messages } = body

    // No Student ID: every visitor gets a random anonymous ID.
    if (action === 'begin') {
      if (body.terms_accepted !== true || body.age_confirmed !== true) {
        return json({ ok: false, reason: 'confirmations_required' })
      }

      if (!Object.hasOwn(SECTIONS, String(body.section))) return json({ ok: false }, 400)
      const sec = body.section as Section

      const id = sec + '-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()

      const { error: createError } = await db
        .from('students')
        .insert({ student_id: id, quiz_required: true })

      if (createError) return json({ ok: false }, 500)

      const { data: challenge, error } = await db
        .from('entry_checks')
        .insert({ student_id: id, terms_accepted: true, age_confirmed: true })
        .select('challenge_id')
        .single()

      if (error || !challenge) return json({ ok: false }, 500)

      return json({ ok: true, challenge_id: challenge.challenge_id, questions: publicQuestions(sec) })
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

      const quiz = SECTIONS[sectionOf(check.student_id)]
      if (!quiz || !quiz[q - 1]) return json({ ok: false, reason: 'invalid' }, 400)
      const correct = cleanAnswer(answer) === cleanAnswer(quiz[q - 1].answer)

      if (!correct) {
        return json({ ok: true, correct: false })
      }

      if (q < quiz.length) {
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

      if (!student?.active || student.quiz_required || !Object.hasOwn(SECTIONS, sectionOf(session.student_id))) {
        return json({ ok: false, reason: 'bad_token' }, 401)
      }

      const { data, error } = await db.rpc('match_v2', { p_token: token })
      if (error) {
        console.error('match_v2:', error.message)
        return json({ ok: false }, 500)
      }

      return json({ ok: true, room: data, online: await online() })
    }

    if (action === 'leave') {
      if (!token) return json({ ok: false }, 400)
      await db.from('match_queue').delete().eq('token', String(token))
      await db.rpc('leave_all', { p_token: token })
      return json({ ok: true })
    }

    // Keeps the online count correct while a chat is open.
    if (action === 'ping') {
      if (!token) return json({ ok: false }, 400)
      await db.from('sessions').update({ last_seen: new Date().toISOString() }).eq('token', token)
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

    return json({ ok: false }, 500)
  }
})