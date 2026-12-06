-- StackOptimize v24: save what a person chooses or changes, on the schedule page or on the
-- instant schedule shown right after submit (choice->>'source' = 'instant' | 'schedule_page').
-- Same table as v21; only the code check changes, because an instant save comes before
-- the study team's schedule exists. Safe to run again over v21.
-- Run once in the Supabase SQL editor. Append-only: every save is a new row,
-- so repeated saves from the same code stay available for calibration.
-- Assumes results live in public.intake_schedules with a schedule_code column
-- (as in the existing get_schedule_by_code); adjust the two names below if yours differ.

create table if not exists public.intake_schedule_choices (
  id              bigserial primary key,
  schedule_code   text        not null,
  wording_version text,
  choice          jsonb       not null,
  created_at      timestamptz not null default now()
);
create index if not exists intake_schedule_choices_code_idx on public.intake_schedule_choices (schedule_code);

-- No direct table access for the public; writes go through the function below only.
alter table public.intake_schedule_choices enable row level security;

create or replace function public.save_schedule_choice_by_code(
  p_code text,
  p_wording_version text,
  p_choice jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{4}-[A-Z0-9]{4}$' then
    return jsonb_build_object('status', 'invalid_code');
  end if;
  if not exists (select 1 from public.intake_schedules s where s.schedule_code = p_code)
     and not exists (select 1 from public.intake_responses r
                     where r.response_json->>'scheduleCode' = p_code and r.status = 'completed') then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_choice is null or jsonb_typeof(p_choice) <> 'object' or octet_length(p_choice::text) > 100000 then
    return jsonb_build_object('status', 'invalid_payload');
  end if;
  -- basic rate limits: at most 20 saves a minute and 300 in total per code
  if (select count(*) from public.intake_schedule_choices c
      where c.schedule_code = p_code and c.created_at > now() - interval '1 minute') >= 20 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if (select count(*) from public.intake_schedule_choices c where c.schedule_code = p_code) >= 300 then
    return jsonb_build_object('status', 'limit_reached');
  end if;
  insert into public.intake_schedule_choices (schedule_code, wording_version, choice)
  values (p_code, p_wording_version, p_choice);
  return jsonb_build_object('status', 'saved');
end;
$$;

revoke all on function public.save_schedule_choice_by_code(text, text, jsonb) from public;
grant execute on function public.save_schedule_choice_by_code(text, text, jsonb) to anon, authenticated;

-- For the study team (admin role / service key), one row per save:
-- select schedule_code, created_at,
--        choice->>'source'                 as source,
--        choice->'experiment'->>'id'       as experiment,
--        choice->>'chosen_option'          as chosen_option,
--        choice->>'times_a_day_asked'      as times_a_day_asked,
--        (choice->'metrics'->>'net')::numeric        as overall,
--        (choice->'metrics'->'suggested'->>'net')::numeric as overall_suggested,
--        jsonb_array_length(choice->'moved') as n_moved,
--        choice->'reasons'                 as reasons
-- from public.intake_schedule_choices order by created_at desc;
