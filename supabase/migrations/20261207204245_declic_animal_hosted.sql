create table declic_animal.teacher_sessions (
  session_digest text primary key check (session_digest ~ '^[0-9a-f]{64}$'),
  code_digest text not null,
  expires_at timestamptz not null default (now() + interval '2 hours')
);
alter table declic_animal.teacher_sessions enable row level security;
revoke all on declic_animal.teacher_sessions from public, anon, authenticated;

create function public.declic_animal_commit(p_submission jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  saved declic_animal.submissions%rowtype;
  created boolean;
begin
  insert into declic_animal.submissions (attempt_id, student, result)
  values (p_submission->>'attemptId', p_submission->'student', p_submission->'result')
  on conflict (attempt_id) do nothing returning * into saved;
  created := found;

  if not created then
    select * into saved from declic_animal.submissions where attempt_id = p_submission->>'attemptId';
    if not found or saved.student is distinct from p_submission->'student'
      or saved.result is distinct from p_submission->'result' then
      return jsonb_build_object('conflict', true);
    end if;
  end if;

  return jsonb_build_object('created', created, 'submission', jsonb_build_object(
    'attemptId', saved.attempt_id, 'student', saved.student, 'result', saved.result, 'submittedAt', saved.submitted_at
  ));
end;
$$;

create function public.declic_animal_teacher_login(p_code_digest text, p_session_digest text) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.energy_exam_5e_teacher_access where id and code_sha256 = p_code_digest) then
    return false;
  end if;
  delete from declic_animal.teacher_sessions where expires_at <= now();
  insert into declic_animal.teacher_sessions (session_digest, code_digest) values (p_session_digest, p_code_digest);
  return true;
end;
$$;

create function public.declic_animal_portal_results() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('submissions', coalesce(jsonb_agg(jsonb_build_object(
    'attemptId', attempt_id, 'student', student, 'result', result, 'submittedAt', submitted_at
  ) order by submitted_at desc, attempt_id), '[]'::jsonb))
  from declic_animal.submissions;
$$;

create function public.declic_animal_teacher_results(p_session_digest text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select public.declic_animal_portal_results()
  where exists (
    select 1 from declic_animal.teacher_sessions s
    join public.energy_exam_5e_teacher_access a on a.id and a.code_sha256 = s.code_digest
    where s.session_digest = p_session_digest and s.expires_at > now()
  );
$$;

revoke execute on function public.declic_animal_commit(jsonb), public.declic_animal_teacher_login(text, text),
  public.declic_animal_portal_results(), public.declic_animal_teacher_results(text) from public, anon, authenticated;
grant execute on function public.declic_animal_commit(jsonb), public.declic_animal_teacher_login(text, text),
  public.declic_animal_portal_results(), public.declic_animal_teacher_results(text) to service_role;
