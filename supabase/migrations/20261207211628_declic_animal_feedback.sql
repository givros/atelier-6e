create table declic_animal.feedback (
  attempt_id text primary key references declic_animal.submissions (attempt_id) on delete cascade,
  response jsonb not null check (jsonb_typeof(response) = 'object'),
  responded_at timestamptz not null default now()
);
alter table declic_animal.feedback enable row level security;
revoke all on declic_animal.feedback from public, anon, authenticated;
grant select on declic_animal.feedback to declic_animal_assessment;
create policy local_teacher_feedback on declic_animal.feedback for select to declic_animal_assessment using (true);

create function public.declic_animal_save_feedback(p_attempt_id text, p_feedback jsonb) returns boolean
language sql security definer set search_path = ''
as $$
  with saved as (
    insert into declic_animal.feedback (attempt_id, response)
    select attempt_id, p_feedback from declic_animal.submissions where attempt_id = p_attempt_id
    on conflict (attempt_id) do update set response = excluded.response, responded_at = now()
    returning 1
  )
  select exists (select 1 from saved);
$$;

create or replace function public.declic_animal_portal_results() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('submissions', coalesce(jsonb_agg(jsonb_build_object(
    'attemptId', attempt_id, 'student', student, 'result', result,
    'submittedAt', submitted_at, 'feedback', f.response
  ) order by submitted_at desc, attempt_id), '[]'::jsonb))
  from declic_animal.submissions
  left join declic_animal.feedback f using (attempt_id);
$$;

revoke execute on function public.declic_animal_save_feedback(text, jsonb) from public, anon, authenticated;
grant execute on function public.declic_animal_save_feedback(text, jsonb) to service_role, declic_animal_assessment;
