-- Хозяева, клиенты, подбор и совпадения (спецификация, «Хозяева и клиенты»).
-- Как и хозяева, клиенты закрыты целиком: таблицу читают только функции ниже, и они отдают лишь то, что сотруднику видно.

create table public.clients (
  id bigint generated always as identity primary key,
  agent_id uuid not null references public.profiles (id),
  first_name text check (char_length(first_name) between 1 and 60),
  last_name text check (char_length(last_name) between 1 and 60),
  phone text not null check (phone ~ '^\+\d{10,15}$'),
  phone2 text check (phone2 ~ '^\+\d{10,15}$'),
  note text check (char_length(note) <= 2000),
  status text not null default 'looking' check (status in ('looking', 'found', 'paused')),
  -- Что ищет. Пустой список и null: всё равно.
  deal text not null check (deal in ('sale', 'rent')),
  districts text[] not null default '{}' check (districts <@ array['abay', 'alfarabi', 'enbekshi', 'karatau', 'turan'] and cardinality(districts) <= 5),
  -- 4 значит «четыре и больше».
  rooms smallint[] not null default '{}' check (rooms <@ array[1, 2, 3, 4]::smallint[] and cardinality(rooms) <= 4),
  price_max bigint check (price_max between 1000 and 100000000000),
  area_min numeric(6, 1) check (area_min between 5 and 5000),
  not_first boolean not null default false,
  not_last boolean not null default false,
  renovation text[] not null default '{}' check (renovation <@ array['fresh', 'medium', 'needs', 'rough', 'open_plan', 'other'] and cardinality(renovation) <= 6),
  furniture text[] not null default '{}' check (furniture <@ array['full', 'partial', 'none'] and cardinality(furniture) <= 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index clients_agent on public.clients (agent_id, updated_at desc);
alter table public.clients enable row level security;
revoke all on public.clients from anon, authenticated;

/** Кусок телефона от четырёх цифр в любой записи или каждое слово запроса. Звать только для строк, которые сотруднику видны. */
create function private.person_matches(p_query text, p_text text, p_phones text) returns boolean
language sql immutable set search_path = ''
as $$
  select case
    when q.text = '' then true
    when q.text ~ '^[\d\s()+-]+$' and length(q.digits) >= 4 then
      strpos(p_phones, q.digits) > 0 or (left(q.digits, 1) = '8' and strpos(p_phones, '7' || substr(q.digits, 2)) > 0)
    else not exists (
      select 1 from regexp_split_to_table(q.text, '[\s,]+') s where s <> '' and strpos(lower(p_text), s) = 0
    )
  end
  from (select t as text, regexp_replace(t, '\D', '', 'g') as digits from (select lower(btrim(left(coalesce(p_query, ''), 100))) as t) x) q
$$;
revoke all on function private.person_matches(text, text, text) from public, anon, authenticated;

-- Хозяева -------------------------------------------------------------------

/** Хозяева, которых сотрудник видит: свои, для администратора все, и хозяева общедоступных объектов. */
create function public.search_owners(p_query text default '') returns setof public.owners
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
      where v_admin or w.agent_id = v_me or exists (
        select 1 from public.object_private x join public.objects o on o.id = x.object_id where x.owner_id = w.id and o.is_shared
      )
    )
    select v.* from visible v
    where private.person_matches(p_query, concat_ws(' ', v.first_name, v.last_name, v.note), concat_ws(' ', v.phone, v.phone2));
end
$$;

/** Объекты хозяина, только те, которые сотрудник может править: по общедоступному объекту остальные не открываются. */
create function public.owner_objects(p_owners bigint[]) returns table (owner_id bigint, object_id bigint, deal text, status text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_admin boolean := private.is_admin();
begin
  if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select x.owner_id, o.id, o.deal, o.status
    from public.object_private x join public.objects o on o.id = x.object_id
    where x.owner_id = any (p_owners) and (v_admin or o.agent_id = v_me or o.is_shared);
end
$$;

/** Новый хозяин (p_id пустой) или правка видимого. Поля: first_name, last_name, phone, phone2, note. */
create function public.save_owner(p_id bigint, p_data jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  w public.owners := jsonb_populate_record(null::public.owners, p_data);
begin
  if p_id is null then
    if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
    insert into public.owners (agent_id, first_name, last_name, phone, phone2, note)
      values (auth.uid(), w.first_name, w.last_name, w.phone, w.phone2, w.note) returning id into p_id;
  else
    if not private.can_see_owner(p_id) then raise exception 'forbidden' using errcode = '42501'; end if;
    update public.owners b set first_name = w.first_name, last_name = w.last_name, phone = w.phone, phone2 = w.phone2, note = w.note, updated_at = now()
      where b.id = p_id;
  end if;
  return p_id;
exception when unique_violation then
  raise exception 'owner_exists' using errcode = '23505';
end
$$;

/** Один телефон у хозяев разных агентов. Только администратору. */
create function public.owner_matches()
returns table (phone text, owner_id bigint, first_name text, last_name text, agent_id uuid, agent_name text, objects bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    with numbers as (
      select w.phone as number, w.id, w.agent_id as agent from public.owners w
      union
      select w.phone2, w.id, w.agent_id from public.owners w where w.phone2 is not null
    ), twice as (
      select n.number from numbers n group by n.number having count(distinct n.agent) > 1
    )
    select n.number, w.id, w.first_name, w.last_name, p.id, p.full_name,
      (select count(*) from public.object_private x where x.owner_id = w.id)
    from twice t
    join numbers n on n.number = t.number
    join public.owners w on w.id = n.id
    join public.profiles p on p.id = w.agent_id
    order by n.number, w.created_at, w.id;
end
$$;

-- Проверка дублей теперь замечает и второй телефон чужого хозяина. Свой по второму телефону не подставляется:
-- объект привязывается к хозяину по основному.
create or replace function public.find_owner(p_phone text)
returns table (first_name text, last_name text, phone2 text, agent_id uuid, agent_name text, visible boolean)
language sql stable security definer set search_path = ''
as $$
  select case when v.ok then w.first_name end, case when v.ok then w.last_name end, case when v.ok then w.phone2 end,
    p.id, p.full_name, v.ok
  from public.owners w
  join public.profiles p on p.id = w.agent_id
  cross join lateral (select private.can_see_owner(w.id) and w.phone = p_phone as ok) v
  where (w.phone = p_phone or (w.phone2 = p_phone and w.agent_id <> auth.uid())) and private.is_staff()
  order by (w.agent_id = auth.uid()) desc, v.ok desc, w.id
$$;

-- Клиенты -------------------------------------------------------------------

/** Клиента видят и правят внёсший агент и администратор. */
create function private.can_see_client(p_client bigint) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_admin() or (private.is_staff() and exists (
    select 1 from public.clients c where c.id = p_client and c.agent_id = auth.uid()
  ))
$$;
revoke all on function private.can_see_client(bigint) from public, anon;
grant execute on function private.can_see_client(bigint) to authenticated, service_role;

create function public.search_clients(p_query text default '') returns setof public.clients
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_admin boolean := private.is_admin();
begin
  if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    with visible as materialized (select c.* from public.clients c where v_admin or c.agent_id = v_me)
    select v.* from visible v
    where private.person_matches(p_query, concat_ws(' ', v.first_name, v.last_name, v.note), concat_ws(' ', v.phone, v.phone2));
end
$$;

/** Новый клиент (p_id пустой) или правка. Статус меняет set_client_status. */
create function public.save_client(p_id bigint, p_data jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  c public.clients := jsonb_populate_record(null::public.clients, p_data);
begin
  if p_id is null then
    if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
    insert into public.clients (agent_id, first_name, last_name, phone, phone2, note, deal, districts, rooms, price_max, area_min,
        not_first, not_last, renovation, furniture)
      values (auth.uid(), c.first_name, c.last_name, c.phone, c.phone2, c.note, c.deal, coalesce(c.districts, '{}'), coalesce(c.rooms, '{}'),
        c.price_max, c.area_min, coalesce(c.not_first, false), coalesce(c.not_last, false), coalesce(c.renovation, '{}'), coalesce(c.furniture, '{}'))
      returning id into p_id;
  else
    if not private.can_see_client(p_id) then raise exception 'forbidden' using errcode = '42501'; end if;
    update public.clients b set first_name = c.first_name, last_name = c.last_name, phone = c.phone, phone2 = c.phone2, note = c.note,
        deal = c.deal, districts = coalesce(c.districts, '{}'), rooms = coalesce(c.rooms, '{}'), price_max = c.price_max, area_min = c.area_min,
        not_first = coalesce(c.not_first, false), not_last = coalesce(c.not_last, false),
        renovation = coalesce(c.renovation, '{}'), furniture = coalesce(c.furniture, '{}'), updated_at = now()
      where b.id = p_id;
  end if;
  return p_id;
end
$$;

create function public.set_client_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_see_client(p_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.clients set status = p_status, updated_at = now() where id = p_id;
end
$$;

/**
 * Активные объекты под запрос клиента, включая чужие.
 * Для сохранения объекта хватает района, комнат и цены, поэтому незаполненные площадь, этаж, ремонт и мебель не отсеивают.
 * Без set search_path: с ним Postgres не встраивает функцию в запрос, и подбор на тысячах объектов упирается в таймаут.
 * Здесь только встроенные операторы, а вызывающие функции ставят пустой search_path сами.
 */
create function private.fits(c public.clients, o public.objects) returns boolean
language sql immutable
as $$
  select o.status = 'active' and o.deal = c.deal
    and (c.districts = '{}' or o.district = any (c.districts))
    and (c.rooms = '{}' or least(o.rooms, 4) = any (c.rooms))
    and (c.price_max is null or o.price <= c.price_max)
    and (c.area_min is null or o.area is null or o.area >= c.area_min)
    and (not c.not_first or o.floor is null or o.floor > 1)
    and (not c.not_last or o.last_floor is not true)
    and (c.renovation = '{}' or o.renovation is null or o.renovation = any (c.renovation))
    and (c.furniture = '{}' or o.furniture is null or o.furniture = any (c.furniture))
$$;
revoke all on function private.fits(public.clients, public.objects) from public, anon, authenticated;

create function public.client_objects(p_client bigint) returns setof public.objects
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.can_see_client(p_client) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select o.* from public.clients c join public.objects o on private.fits(c, o) where c.id = p_client;
end
$$;

/** Сколько объектов подходит каждому клиенту страницы, не больше ста за раз. Чужих клиентов пропускает. */
create function public.client_counts(p_clients bigint[]) returns table (client_id bigint, objects bigint)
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
    where c.id = any (p_clients[1:100]) and (v_admin or c.agent_id = v_me)
    group by c.id;
end
$$;

grant execute on function public.search_owners(text), public.owner_objects(bigint[]), public.save_owner(bigint, jsonb), public.owner_matches(),
  public.search_clients(text), public.save_client(bigint, jsonb), public.set_client_status(bigint, text),
  public.client_objects(bigint), public.client_counts(bigint[])
  to authenticated;
