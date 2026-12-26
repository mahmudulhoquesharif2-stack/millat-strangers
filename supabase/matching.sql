-- Run the whole file once in Supabase SQL Editor. If anything fails, nothing changes.
begin;

create table if not exists public.match_queue (
  token      text primary key,
  section    text not null,
  same_group boolean not null,
  since      timestamptz not null default now(),
  seen       timestamptz not null default now(),
  room       text
);
alter table public.match_queue enable row level security;
revoke all on public.match_queue from anon, authenticated;

create or replace function public.match_v2(p_token text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_sid     text;
  v_me      match_queue%rowtype;
  v_partner match_queue%rowtype;
  v_on      boolean;
  v_a       rooms.a%type;
  v_b       rooms.b%type;
  v_room    text;
begin
  perform pg_advisory_xact_lock(hashtext('match_v2'));

  select s.student_id into v_sid from sessions s where s.token::text = p_token;
  if v_sid is null then raise exception 'bad token'; end if;
  update sessions set last_seen = now() where token::text = p_token;
  delete from match_queue where seen < now() - interval '1 day';

  select * into v_me from match_queue where token = p_token;
  if v_me.room is not null then
    if exists (select 1 from match_queue where room = v_me.room and token <> p_token) then
      return v_me.room;
    end if;
    delete from match_queue where token = p_token;
    v_me := null;
  end if;

  if v_me.token is null or v_me.seen < now() - interval '6 seconds' then
    delete from match_queue where token = p_token;
    insert into match_queue (token, section, same_group)
    values (p_token, split_part(v_sid, '-', 1), random() < 0.13)
    returning * into v_me;
  else
    update match_queue set seen = now() where token = p_token;
  end if;

  -- weighting is on with 40+ online, or at least 5 online from each section
  with online as (
    select split_part(student_id, '-', 1) as sec, count(distinct student_id) as n
    from sessions where last_seen > now() - interval '40 seconds' group by 1
  )
  select coalesce(sum(n), 0) >= 40
         or count(*) filter (where sec in ('TB','JB','MW','TG') and n >= 5) = 4
  into v_on from online;

  select q.* into v_partner from match_queue q
  where q.token <> p_token
    and q.room is null
    and q.seen > now() - interval '6 seconds'
    and (not v_on or (
          (v_me.since < now() - interval '10 seconds'
            or ((q.section in ('TB','JB')) = (v_me.section in ('TB','JB'))) = v_me.same_group)
      and (q.since < now() - interval '10 seconds'
            or ((q.section in ('TB','JB')) = (v_me.section in ('TB','JB'))) = q.same_group)
    ))
  order by q.since
  limit 1;

  if v_partner.token is null then return null; end if;

  v_a := p_token;
  v_b := v_partner.token;
  perform leave_all(v_a);
  perform leave_all(v_b);
  insert into rooms (a, b) values (v_a, v_b) returning id::text into v_room;
  update match_queue set room = v_room where token in (p_token, v_partner.token);
  return v_room;
end $$;

revoke execute on function public.match_v2(text) from public, anon, authenticated;
grant execute on function public.match_v2(text) to service_role;
grant select, delete on public.match_queue to service_role;

-- self test with two temporary users
do $$
declare t1 text; t2 text; r1 text; r2 text;
begin
  insert into students (student_id, quiz_required) values ('TB-SELFTEST0001', false), ('MW-SELFTEST0002', false);
  insert into sessions (student_id) values ('TB-SELFTEST0001') returning token::text into t1;
  insert into sessions (student_id) values ('MW-SELFTEST0002') returning token::text into t2;
  delete from match_queue;
  perform match_v2(t1);
  r2 := match_v2(t2);
  r1 := match_v2(t1);
  if r1 is null or r1 is distinct from r2 then
    -- weighting may be on: wait out the preference, then retry
    update match_queue set since = now() - interval '11 seconds' where token in (t1, t2);
    r2 := match_v2(t2);
    r1 := match_v2(t1);
  end if;
  if r1 is null or r1 is distinct from r2 then raise exception 'matching self test failed'; end if;
  perform leave_all(token) from sessions where token::text in (t1, t2);
  delete from match_queue where token in (t1, t2);
  delete from rooms where id::text = r1;
  delete from sessions where student_id like '%-SELFTEST%';
  delete from students where student_id like '%-SELFTEST%';
end $$;

commit;