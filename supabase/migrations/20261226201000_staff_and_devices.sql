-- Сотрудники, роли и лимит устройств (спецификация, «Вход и устройства»).
-- Данные отдаются только сессии, привязанной к разрешённому устройству: пароля и прямого запроса к API мало.

create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Новая функция закрыта, пока миграция явно не выдаст права.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- Таблицы -------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 80),
  phone text not null unique check (phone ~ '^\+7\d{10}$'),
  role text not null default 'agent' check (role in ('owner', 'admin', 'agent')),
  status text not null default 'active' check (status in ('active', 'dismissed')),
  created_at timestamptz not null default now()
);
create unique index profiles_one_owner on public.profiles (role) where role = 'owner';

-- Отдельно от profiles: коллегам видны имя и телефон, но не это.
create table public.staff_access (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  device_slots smallint not null default 1 check (device_slots between 1 and 10),
  must_change_password boolean not null default true
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  label text not null check (char_length(label) between 1 and 80),
  first_login_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (user_id, token_hash)
);

create table private.device_sessions (
  session_id uuid primary key,
  device_id uuid not null references public.devices (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index device_sessions_device on private.device_sessions (device_id);

create table public.login_denials (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 80),
  created_at timestamptz not null default now()
);
create index login_denials_user on public.login_denials (user_id, created_at desc);

-- Попытки входа по адресу: сайт входит в Auth со своего сервера, и лимит Auth по адресу был бы общим на всех.
create table private.login_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index login_attempts_ip on private.login_attempts (ip_hash, created_at);

-- Одноразовая ссылка, по которой создаётся владелец. Хранится только хэш.
create table private.owner_setup (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$')
);

-- Кто спрашивает ------------------------------------------------------------

create function private.session_id() returns uuid
language sql stable set search_path = ''
as $$ select nullif(auth.jwt() ->> 'session_id', '')::uuid $$;

/** Сессия активного сотрудника с разрешённого устройства, даже если пароль ещё временный. */
create function private.on_device() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from private.device_sessions s
    -- Закрытая в Auth сессия теряет доступ сразу, а не когда истечёт её JWT.
    join auth.sessions a on a.id = s.session_id and a.user_id = auth.uid()
    join public.devices d on d.id = s.device_id
    join public.profiles p on p.id = d.user_id
    where s.session_id = private.session_id()
      and d.user_id = auth.uid()
      and p.status = 'active'
  )
$$;

/** Полный вход: устройство разрешено и временный пароль уже заменён. Проверка для всех рабочих данных. */
create function private.is_staff() returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.on_device() and exists (
    select 1 from public.staff_access a where a.user_id = auth.uid() and not a.must_change_password
  )
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_staff() and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner', 'admin')
  )
$$;

/** Владелец управляет всеми, администратор только агентами. */
create function private.can_manage(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_admin() and exists (
    select 1
    from public.profiles me, public.profiles t
    where me.id = auth.uid() and t.id = target and (me.role = 'owner' or t.role = 'agent')
  )
$$;

revoke all on all functions in schema private from public, anon;
grant execute on function private.session_id(), private.on_device(), private.is_staff(), private.is_admin(), private.can_manage(uuid)
  to authenticated, service_role;

-- Чтение --------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.staff_access enable row level security;
alter table public.devices enable row level security;
alter table public.login_denials enable row level security;
alter table private.device_sessions enable row level security;
alter table private.login_attempts enable row level security;
alter table private.owner_setup enable row level security;

revoke all on public.profiles, public.staff_access, public.devices, public.login_denials from anon, authenticated;
grant select on public.profiles, public.staff_access, public.login_denials to authenticated;
grant select (id, user_id, label, first_login_at, last_seen_at) on public.devices to authenticated;

create policy "Сотрудники видят коллег" on public.profiles
  for select to authenticated using ((select private.is_staff()));
create policy "Доступ видит администратор" on public.staff_access
  for select to authenticated using ((select private.is_admin()));
create policy "Свои устройства, администратору все" on public.devices
  for select to authenticated
  using ((user_id = (select auth.uid()) and (select private.is_staff())) or (select private.is_admin()));
create policy "Отказы видит администратор" on public.login_denials
  for select to authenticated using ((select private.is_admin()));

-- Вход: вызывает только сервер сайта ----------------------------------------

/**
 * Привязывает новую сессию к устройству. 'ok': устройство знакомое или есть свободное место.
 * 'denied': мест нет, отказ записан. 'closed': сотрудника нет или он уволен.
 */
create function public.register_device(p_user uuid, p_session uuid, p_token_hash text, p_label text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text;
  v_device uuid;
  v_slots int;
begin
  -- Блокировка строки: два одновременных входа не займут одно место.
  select p.role into v_role from public.profiles p where p.id = p_user and p.status = 'active' for update;
  if not found then return 'closed'; end if;
  if not exists (select 1 from auth.sessions s where s.id = p_session and s.user_id = p_user) then
    return 'closed';
  end if;

  select d.id into v_device from public.devices d where d.user_id = p_user and d.token_hash = p_token_hash;
  if found then
    update public.devices set last_seen_at = now(), label = p_label where id = v_device;
  else
    select a.device_slots into v_slots from public.staff_access a where a.user_id = p_user;
    if v_role <> 'owner' and (select count(*) from public.devices d where d.user_id = p_user) >= v_slots then
      insert into public.login_denials (user_id, label) values (p_user, p_label);
      delete from public.login_denials l
        where l.user_id = p_user
          and l.id not in (select x.id from public.login_denials x where x.user_id = p_user order by x.id desc limit 20);
      delete from auth.sessions s where s.id = p_session;
      return 'denied';
    end if;
    insert into public.devices (user_id, token_hash, label) values (p_user, p_token_hash, p_label) returning id into v_device;
  end if;

  insert into private.device_sessions (session_id, device_id) values (p_session, v_device)
    on conflict (session_id) do nothing;
  delete from private.device_sessions ds
    where ds.device_id = v_device and not exists (select 1 from auth.sessions s where s.id = ds.session_id);
  return 'ok';
end
$$;

/**
 * Записывает попытку до проверки пароля, чтобы параллельные запросы не обошли счёт: не больше 20 ошибок за 15 минут.
 * Возвращает номер попытки или null, если адресу пора подождать. Лимит общий на офис за одним адресом.
 */
create function public.login_attempt(p_ip_hash text) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));
  delete from private.login_attempts where created_at < now() - interval '15 minutes';
  if (select count(*) from private.login_attempts a where a.ip_hash = p_ip_hash) >= 20 then return null; end if;
  insert into private.login_attempts (ip_hash) values (p_ip_hash) returning id into v_id;
  return v_id;
end
$$;

/** Пароль подошёл: попытка не считается ошибкой. */
create function public.login_succeeded(p_attempt bigint) returns void
language sql security definer set search_path = ''
as $$ delete from private.login_attempts where id = p_attempt $$;

/** Сервер зовёт после того, как Auth принял новый пароль. */
create function public.password_changed(p_user uuid) returns void
language sql security definer set search_path = ''
as $$ update public.staff_access set must_change_password = false where user_id = p_user $$;

/** Ссылка владельца ещё действует: токен верный и владельца нет. */
create function public.owner_setup_open(p_token_hash text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.owner_setup s where s.token_hash = p_token_hash)
    and not exists (select 1 from public.profiles p where p.role = 'owner')
$$;

create function public.create_owner(p_token_hash text, p_user uuid, p_name text, p_phone text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.owner_setup where token_hash = p_token_hash;
  if not found then raise exception 'setup_closed' using errcode = '42501'; end if;
  insert into public.profiles (id, full_name, phone, role) values (p_user, btrim(p_name), p_phone, 'owner');
  insert into public.staff_access (user_id, must_change_password) values (p_user, false);
end
$$;

-- Действия сотрудника под его сессией ---------------------------------------

/** Кто вошёл. Пусто, если устройство удалили, сотрудника уволили или вход не через сайт. */
create function public.my_access()
returns table (id uuid, full_name text, phone text, role text, must_change_password boolean)
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.on_device() then return; end if;
  update public.devices d set last_seen_at = now()
    from private.device_sessions s
    where s.session_id = private.session_id() and d.id = s.device_id and d.last_seen_at < now() - interval '10 minutes';
  return query
    select p.id, p.full_name, p.phone, p.role, a.must_change_password
    from public.profiles p join public.staff_access a on a.user_id = p.id
    where p.id = auth.uid();
end
$$;

/** Аккаунт в Auth уже создал сервер; права и роль проверяет база. */
create function public.add_staff(p_user uuid, p_name text, p_phone text, p_role text, p_slots int) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role not in ('admin', 'agent') then raise exception 'bad_role' using errcode = '22023'; end if;
  if p_role = 'admin' and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.profiles (id, full_name, phone, role) values (p_user, btrim(p_name), p_phone, p_role);
  insert into public.staff_access (user_id, device_slots) values (p_user, p_slots);
end
$$;

/** Имя и телефон. Телефон это логин: сервер следом меняет его и в Auth. */
create function public.update_staff(p_user uuid, p_name text, p_phone text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_manage(p_user) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles set full_name = btrim(p_name), phone = p_phone where id = p_user;
end
$$;

create function public.set_staff_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() or not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role not in ('admin', 'agent') then raise exception 'bad_role' using errcode = '22023'; end if;
  update public.profiles set role = p_role where id = p_user and role <> 'owner';
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
end
$$;

/** Владелец передаёт роль действующему администратору и сам становится администратором. */
create function public.transfer_ownership(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles set role = 'admin' where id = auth.uid() and role = 'owner';
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles p set role = 'owner'
    where p.id = p_user and p.role = 'admin' and p.status = 'active'
      and exists (select 1 from public.staff_access a where a.user_id = p.id and not a.must_change_password);
  if not found then raise exception 'not_ready' using errcode = '22023'; end if;
  -- Лимит снова действует на прежнего владельца: уже занятые устройства остаются.
  update public.staff_access a
    set device_slots = least(10, greatest(a.device_slots, (select count(*) from public.devices d where d.user_id = a.user_id)))
    where a.user_id = auth.uid();
end
$$;

/** Число мест не опускается ниже уже занятых: сначала удаляют устройство. */
create function public.set_device_slots(p_user uuid, p_slots int) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_manage(p_user) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.profiles p where p.id = p_user for update;
  if p_slots < (select count(*) from public.devices d where d.user_id = p_user) then
    raise exception 'slots_in_use' using errcode = '22023';
  end if;
  update public.staff_access set device_slots = p_slots where user_id = p_user;
end
$$;

/** Место освобождается, вход на этом устройстве закрывается сразу. */
create function public.remove_device(p_device uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid;
begin
  select d.user_id into v_user from public.devices d where d.id = p_device;
  if not found or not private.can_manage(v_user) then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from auth.sessions s using private.device_sessions ds where ds.device_id = p_device and s.id = ds.session_id;
  delete from public.devices where id = p_device;
end
$$;

/**
 * Закрывает все входы сотрудника, устройства остаются за ним. Сервер зовёт до смены пароля в Auth и ещё раз после:
 * между ними старый пароль ещё действует.
 */
create function public.start_password_reset(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_user = auth.uid() or not private.can_manage(p_user) then raise exception 'forbidden' using errcode = '42501'; end if;
  -- Та же блокировка, что у register_device: вход, начатый раньше, успеет записаться и тоже закроется.
  perform 1 from public.profiles p where p.id = p_user for update;
  update public.staff_access set must_change_password = true where user_id = p_user;
  delete from private.device_sessions ds using public.devices d where d.user_id = p_user and ds.device_id = d.id;
  delete from auth.sessions s where s.user_id = p_user;
end
$$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.register_device(uuid, uuid, text, text), public.login_attempt(text), public.login_succeeded(bigint),
  public.password_changed(uuid), public.owner_setup_open(text), public.create_owner(text, uuid, text, text)
  to service_role;
grant execute on function
  public.my_access(), public.add_staff(uuid, text, text, text, int), public.set_staff_role(uuid, text),
  public.transfer_ownership(uuid), public.update_staff(uuid, text, text),
  public.set_device_slots(uuid, int), public.remove_device(uuid), public.start_password_reset(uuid)
  to authenticated;

-- Ссылка для первого владельца. Токен случайный, 256 бит, поэтому хэш в открытом репозитории его не раскрывает.
insert into private.owner_setup (token_hash) values ('7fdda2ec150f110dcfa7ba8d86655b4a0d7679176073d5b0f5384cd480bb7ab9');
