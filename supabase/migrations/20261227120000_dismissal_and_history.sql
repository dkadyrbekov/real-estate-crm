-- Увольнение, передача записей и история объекта (спецификация, «Общедоступные объекты и увольнение»).

alter table public.profiles add column dismissed_at timestamptz;
-- Отдельный объект открывает set_object_shared. Хозяев и клиентов открывают только вместе со всеми записями уволенного.
alter table public.owners add column is_shared boolean not null default false;
alter table public.clients add column is_shared boolean not null default false;

-- Кто видит хозяев и клиентов: добавились открытые всем ------------------------

create or replace function private.can_see_owner(p_owner bigint) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_admin() or (private.is_staff() and (
    exists (select 1 from public.owners w where w.id = p_owner and (w.agent_id = auth.uid() or w.is_shared))
    or exists (
      select 1 from public.object_private x join public.objects o on o.id = x.object_id
      where x.owner_id = p_owner and o.is_shared
    )
  ))
$$;

create or replace function private.can_see_client(p_client bigint) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_admin() or (private.is_staff() and exists (
    select 1 from public.clients c where c.id = p_client and (c.agent_id = auth.uid() or c.is_shared)
  ))
$$;

create or replace function public.search_owners(p_query text default '') returns setof public.owners
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_admin boolean := private.is_admin();
begin
  if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    with visible as materialized (
      select w.* from public.owners w
      where v_admin or w.agent_id = v_me or w.is_shared or exists (
        select 1 from public.object_private x join public.objects o on o.id = x.object_id where x.owner_id = w.id and o.is_shared
      )
    )
    select v.* from visible v
    where private.person_matches(p_query, concat_ws(' ', v.first_name, v.last_name, v.note), concat_ws(' ', v.phone, v.phone2));
end
$$;

create or replace function public.search_clients(p_query text default '') returns setof public.clients
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_admin boolean := private.is_admin();
begin
  if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    with visible as materialized (select c.* from public.clients c where v_admin or c.agent_id = v_me or c.is_shared)
    select v.* from visible v
    where private.person_matches(p_query, concat_ws(' ', v.first_name, v.last_name, v.note), concat_ws(' ', v.phone, v.phone2));
end
$$;

create or replace function public.client_counts(p_clients bigint[]) returns table (client_id bigint, objects bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_admin boolean := private.is_admin();
begin
  if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select c.id, count(o.id)
    from public.clients c left join public.objects o on private.fits(c, o)
    where c.id = any (p_clients[1:100]) and (v_admin or c.agent_id = v_me or c.is_shared)
    group by c.id;
end
$$;

/** Закрывая объект, закрываем и его хозяина, если тот был открыт вместе со всеми записями уволенного. */
create or replace function public.set_object_shared(p_id bigint, p_shared boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.objects set is_shared = p_shared, updated_at = now(), updated_by = auth.uid() where id = p_id;
  if not p_shared then
    update public.owners w set is_shared = false
      from public.object_private x where x.object_id = p_id and w.id = x.owner_id and w.is_shared;
  end if;
end
$$;

-- Увольнение ----------------------------------------------------------------

/** Вход закрывается сразу: is_staff() требует active, а сессии удаляются, чтобы не ожили при возвращении. */
create function public.dismiss_staff(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_manage(p_user) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles set status = 'dismissed', dismissed_at = now() where id = p_user and role <> 'owner' and status = 'active';
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from private.device_sessions s using public.devices d where d.id = s.device_id and d.user_id = p_user;
  delete from auth.sessions s where s.user_id = p_user;
end
$$;

/** Возвращает вход с прежними местами и устройствами. Записи остаются такими, какими их оставил администратор. */
create function public.restore_staff(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_manage(p_user) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles set status = 'active', dismissed_at = null where id = p_user and status = 'dismissed';
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
end
$$;

/** Сколько записей у каждого сотрудника и сколько из них закрыто от остальных агентов. */
create function public.staff_records()
returns table (agent_id uuid, objects bigint, owners bigint, clients bigint, closed bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select r.agent, count(*) filter (where r.kind = 'object'), count(*) filter (where r.kind = 'owner'),
      count(*) filter (where r.kind = 'client'), count(*) filter (where not r.is_shared)
    from (
      select o.agent_id as agent, 'object' as kind, o.is_shared from public.objects o
      union all select w.agent_id, 'owner', w.is_shared or exists (
        select 1 from public.object_private x join public.objects o on o.id = x.object_id where x.owner_id = w.id and o.is_shared
      ) from public.owners w
      union all select c.agent_id, 'client', c.is_shared from public.clients c
    ) r
    group by r.agent;
end
$$;

/** Записи решают только у уволенного. Блокировка строки: его не вернут посреди передачи. */
create function private.lock_dismissed(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_manage(p_user) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.profiles p where p.id = p_user and p.status = 'dismissed' for update;
  if not found then raise exception 'not_dismissed' using errcode = '22023'; end if;
end
$$;

/** Открывает всем агентам или закрывает обратно все объекты, хозяев и клиентов уволенного. */
create function public.set_records_shared(p_user uuid, p_shared boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_dismissed(p_user);
  update public.objects set is_shared = p_shared where agent_id = p_user and is_shared <> p_shared;
  update public.owners set is_shared = p_shared where agent_id = p_user and is_shared <> p_shared;
  update public.clients set is_shared = p_shared where agent_id = p_user and is_shared <> p_shared;
end
$$;

/**
 * Хозяин переходит к другому агенту: со всеми объектами или, если задан p_object, только с этим.
 * Остались другие объекты: у нового агента появляется копия. Такой телефон у него уже есть: записи сливаются, ничего не теряя.
 */
create function private.move_owner(p_owner bigint, p_to uuid, p_object bigint default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  w public.owners;
  t public.owners;
  v_rest boolean;
begin
  select * into w from public.owners b where b.id = p_owner for update;
  if not found or w.agent_id = p_to then return; end if;
  v_rest := p_object is not null and exists (select 1 from public.object_private x where x.owner_id = p_owner and x.object_id <> p_object);
  select * into t from public.owners b where b.agent_id = p_to and b.phone = w.phone for update;
  if t.id is null and not v_rest then
    update public.owners b set agent_id = p_to, is_shared = false where b.id = p_owner;
    return;
  end if;
  if t.id is null then
    insert into public.owners (agent_id, first_name, last_name, phone, phone2, note)
      values (p_to, w.first_name, w.last_name, w.phone, w.phone2, w.note) returning * into t;
  else
    update public.owners b set
        first_name = coalesce(t.first_name, w.first_name),
        last_name = coalesce(t.last_name, w.last_name),
        phone2 = coalesce(t.phone2, w.phone2),
        note = left(concat_ws(E'\n', t.note,
          case when (t.first_name <> w.first_name or t.last_name <> w.last_name) and strpos(coalesce(t.note, ''), concat_ws(' ', w.first_name, w.last_name)) = 0
            then concat_ws(' ', w.first_name, w.last_name) end,
          case when t.phone2 <> w.phone2 and strpos(coalesce(t.note, ''), w.phone2) = 0 then w.phone2 end,
          case when strpos(coalesce(t.note, ''), w.note) = 0 or t.note is null then w.note end), 2000),
        updated_at = now()
      where b.id = t.id;
  end if;
  update public.object_private x set owner_id = t.id where x.owner_id = p_owner and (p_object is null or x.object_id = p_object);
  if not v_rest then delete from public.owners b where b.id = p_owner; end if;
end
$$;

/** Передаёт все записи уволенного одному агенту. Для остальных они закрыты. */
create function public.transfer_records(p_user uuid, p_to uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner bigint;
begin
  perform private.lock_dismissed(p_user);
  perform 1 from public.profiles p where p.id = p_to and p.status = 'active' for share;
  if not found then raise exception 'bad_agent' using errcode = '22023'; end if;
  for v_owner in select w.id from public.owners w where w.agent_id = p_user order by w.id loop
    perform private.move_owner(v_owner, p_to);
  end loop;
  update public.objects set agent_id = p_to, is_shared = false where agent_id = p_user;
  update public.clients set agent_id = p_to, is_shared = false where agent_id = p_user;
end
$$;

/** Меняет агента одного объекта вместе с хозяином. */
create function public.set_object_agent(p_id bigint, p_to uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_from uuid;
  v_owner bigint;
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.profiles p where p.id = p_to and p.status = 'active' for share;
  if not found then raise exception 'bad_agent' using errcode = '22023'; end if;
  select o.agent_id into v_from from public.objects o where o.id = p_id for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_from = p_to then return; end if;
  select x.owner_id into v_owner from public.object_private x where x.object_id = p_id;
  if v_owner is not null then perform private.move_owner(v_owner, p_to, p_id); end if;
  update public.objects set agent_id = p_to, updated_at = now(), updated_by = auth.uid() where id = p_id;
end
$$;

/** Удаляет объект насовсем. Файлы сайт убирает из хранилища раньше: без объекта их уже не найти. Хозяин остаётся. */
create function public.delete_object(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.objects where id = p_id;
end
$$;

-- История -------------------------------------------------------------------

-- Пишут триггеры, поэтому мимо истории не пройдёт ни одна функция. Закрытые значения (адрес, хозяин, окончательная цена) не хранятся.
create table public.object_history (
  id bigint generated always as identity primary key,
  object_id bigint not null references public.objects (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  event text not null check (event in ('created', 'price', 'status', 'shared', 'agent', 'fields',
    'photo_added', 'photo_removed', 'video_added', 'video_removed', 'document_added', 'document_removed', 'link_added', 'link_removed')),
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index object_history_object on public.object_history (object_id, id desc);
alter table public.object_history enable row level security;
revoke all on public.object_history from public, anon, authenticated;

create function private.log_object(p_object bigint, p_event text, p_data jsonb default '{}') returns void
language plpgsql security definer set search_path = ''
as $$
declare
  h public.object_history;
begin
  -- Подряд добавленные файлы и правки полей одного человека складываются в одну строку.
  if p_event = 'fields' or p_event ~ '_(added|removed)$' then
    select * into h from public.object_history b where b.object_id = p_object order by b.id desc limit 1;
    if h.event = p_event and h.actor_id is not distinct from auth.uid() and h.created_at > now() - interval '10 minutes' then
      update public.object_history b set created_at = now(), data = case when p_event = 'fields'
          then jsonb_build_object('fields', (select jsonb_agg(distinct f) from jsonb_array_elements(h.data -> 'fields' || (p_data -> 'fields')) f))
          else jsonb_build_object('count', (h.data ->> 'count')::int + 1) end
        where b.id = h.id;
      return;
    end if;
  end if;
  -- Объекта уже нет, когда его файлы удаляются вместе с ним.
  insert into public.object_history (object_id, actor_id, event, data)
    select p_object, auth.uid(), p_event, case when p_event ~ '_(added|removed)$' then '{"count": 1}' else p_data end
    where exists (select 1 from public.objects o where o.id = p_object);
end
$$;

create function private.log_object_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_fields jsonb;
  v_skip text[] := array['id', 'agent_id', 'price', 'status', 'is_shared', 'last_floor', 'created_at', 'updated_at', 'updated_by'];
begin
  if tg_op = 'INSERT' then
    perform private.log_object(new.id, 'created');
    return null;
  end if;
  if new.price <> old.price then perform private.log_object(new.id, 'price', jsonb_build_object('from', old.price, 'to', new.price)); end if;
  if new.status <> old.status then perform private.log_object(new.id, 'status', jsonb_build_object('to', new.status)); end if;
  if new.agent_id <> old.agent_id then
    perform private.log_object(new.id, 'agent', jsonb_build_object('to', (select p.full_name from public.profiles p where p.id = new.agent_id)));
  end if;
  if new.is_shared <> old.is_shared then perform private.log_object(new.id, 'shared', jsonb_build_object('to', new.is_shared)); end if;
  select jsonb_agg(n.key) into v_fields
    from jsonb_each(to_jsonb(new) - v_skip) n where n.value is distinct from to_jsonb(old) -> n.key;
  if v_fields is not null then perform private.log_object(new.id, 'fields', jsonb_build_object('fields', v_fields)); end if;
  return null;
end
$$;
create trigger object_history_objects after insert or update on public.objects
  for each row execute function private.log_object_change();

create function private.log_private_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_fields jsonb;
begin
  select jsonb_agg(n.key) into v_fields
    from jsonb_each(to_jsonb(new) - array['object_id', 'owner_id']) n where n.value is distinct from to_jsonb(old) -> n.key;
  -- При передаче агенту меняется запись хозяина, но не сам хозяин.
  if new.owner_id is distinct from old.owner_id
    and (select w.phone from public.owners w where w.id = new.owner_id) is distinct from (select w.phone from public.owners w where w.id = old.owner_id) then
    v_fields := coalesce(v_fields, '[]') || '["owner"]';
  end if;
  if v_fields is not null then perform private.log_object(new.object_id, 'fields', jsonb_build_object('fields', v_fields)); end if;
  return null;
end
$$;
create trigger object_history_private after update on public.object_private
  for each row execute function private.log_private_change();

create function private.log_file_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(case when tg_op = 'INSERT' then new else old end);
begin
  perform private.log_object((v_row ->> 'object_id')::bigint, coalesce(v_row ->> 'kind', 'photo') || case when tg_op = 'INSERT' then '_added' else '_removed' end);
  return null;
end
$$;
create trigger object_history_photos after insert or delete on public.object_photos
  for each row execute function private.log_file_change();
create trigger object_history_extras after insert or delete on public.object_extras
  for each row execute function private.log_file_change();

-- У объектов, заведённых раньше, история начинается с их создания.
insert into public.object_history (object_id, actor_id, event, created_at)
  select o.id, o.agent_id, 'created', o.created_at from public.objects o;

/** Последние сто изменений. Видит тот, кто может править объект. */
create function public.object_history_of(p_object bigint)
returns table (id bigint, actor_id uuid, actor_name text, event text, data jsonb, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select h.id, h.actor_id, p.full_name, h.event, h.data, h.created_at
  from public.object_history h left join public.profiles p on p.id = h.actor_id
  where h.object_id = p_object and private.can_edit_object(p_object)
  order by h.id desc
  limit 100
$$;

revoke all on function private.lock_dismissed(uuid), private.move_owner(bigint, uuid, bigint), private.log_object(bigint, text, jsonb),
  private.log_object_change(), private.log_private_change(), private.log_file_change() from public, anon, authenticated;
revoke all on function public.dismiss_staff(uuid), public.restore_staff(uuid), public.staff_records(), public.set_records_shared(uuid, boolean),
  public.transfer_records(uuid, uuid), public.set_object_agent(bigint, uuid), public.delete_object(bigint), public.object_history_of(bigint) from public, anon;
grant execute on function public.dismiss_staff(uuid), public.restore_staff(uuid), public.staff_records(), public.set_records_shared(uuid, boolean),
  public.transfer_records(uuid, uuid), public.set_object_agent(bigint, uuid), public.delete_object(bigint), public.object_history_of(bigint)
  to authenticated;
