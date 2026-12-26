-- Диктовка платная: каждому сотруднику не больше 60 записей за сутки. Сама запись и текст не хранятся, только время.

create table private.dictations (
  agent_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index dictations_agent on private.dictations (agent_id, created_at);
alter table private.dictations enable row level security;
revoke all on private.dictations from public, anon, authenticated;

/** Сервер зовёт перед каждой записью под сессией сотрудника. */
create function public.start_dictation() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  -- Одновременные запросы одного сотрудника считаются по очереди.
  perform pg_advisory_xact_lock(hashtextextended('dictation:' || v_me, 0));
  delete from private.dictations d where d.agent_id = v_me and d.created_at < now() - interval '1 day';
  if (select count(*) from private.dictations d where d.agent_id = v_me) >= 60 then
    raise exception 'too_many_dictations' using errcode = '22023';
  end if;
  insert into private.dictations (agent_id) values (v_me);
end
$$;
revoke all on function public.start_dictation() from public, anon;
grant execute on function public.start_dictation() to authenticated;
