-- Объекты, хозяева и фото (спецификация, «Кто что видит» и «Поля объекта»).
-- Закрытое лежит в отдельных таблицах: чужому агенту оно не приходит вообще, а не прячется на экране.

create table public.owners (
  id bigint generated always as identity primary key,
  agent_id uuid not null references public.profiles (id),
  first_name text check (char_length(first_name) between 1 and 60),
  last_name text check (char_length(last_name) between 1 and 60),
  phone text not null check (phone ~ '^\+\d{10,15}$'),
  phone2 text check (phone2 ~ '^\+\d{10,15}$'),
  note text check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (agent_id, phone)
);
create index owners_phone on public.owners (phone);

create table public.objects (
  id bigint generated always as identity (start with 1001) primary key,
  agent_id uuid not null references public.profiles (id),
  deal text not null check (deal in ('sale', 'rent')),
  kind text not null default 'flat' check (kind in ('flat', 'house')),
  -- closed: продан или сдан, смотря по deal.
  status text not null default 'active' check (status in ('active', 'closed', 'inactive', 'archived')),
  is_shared boolean not null default false,
  city text not null default 'shymkent' check (city = 'shymkent'),
  district text not null check (district in ('abay', 'alfarabi', 'enbekshi', 'karatau', 'turan')),
  complex text check (char_length(complex) between 1 and 100),
  street text check (char_length(street) between 1 and 150),
  landmark text check (char_length(landmark) between 1 and 200),
  rooms smallint not null check (rooms between 1 and 20),
  floor smallint check (floor between -2 and 100),
  floors smallint check (floors between 1 and 100),
  area numeric(6, 1) check (area between 5 and 5000),
  kitchen_area numeric(5, 1) check (kitchen_area between 1 and 500),
  year smallint check (year between 1900 and 2100),
  ceiling numeric(3, 2) check (ceiling between 2 and 9),
  housing_class text check (housing_class in ('premium', 'business_plus', 'business', 'comfort', 'economy',
    's77', 's101', 's103', 's105', 's121', 'obkom', 'dorm', 'small_family', 'ex_dorm', 'other')),
  building text check (building in ('brick', 'panel', 'monolith', 'other')),
  renovation text check (renovation in ('fresh', 'medium', 'needs', 'rough', 'open_plan', 'other')),
  furniture text check (furniture in ('full', 'partial', 'none')),
  bathroom text check (bathroom in ('separate', 'combined', 'two')),
  lift boolean,
  exchange boolean,
  features text[] not null default '{}' check (features <@ array['pledged', 'balcony', 'loggia', 'parking', 'corner',
    'business_use', 'isolated_rooms', 'kitchen_studio', 'terrace']),
  appliances text[] not null default '{}' check (appliances <@ array['fridge', 'washer', 'conditioner', 'tv', 'internet']),
  tenants text[] not null default '{}' check (tenants <@ array['children', 'pets']),
  utilities text check (utilities in ('included', 'separate')),
  available_from date,
  -- Рекламная цена или плата в месяц, тенге.
  price bigint not null check (price between 1000 and 100000000000),
  deposit bigint check (deposit between 0 and 100000000000),
  description text check (char_length(description) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  check (floor is null or floors is null or floor <= floors)
);
create index objects_agent on public.objects (agent_id, updated_at desc);
create index objects_list on public.objects (deal, status, updated_at desc);

create table public.object_private (
  object_id bigint primary key references public.objects (id) on delete cascade,
  owner_id bigint references public.owners (id),
  house text check (char_length(house) between 1 and 20),
  entrance text check (char_length(entrance) between 1 and 20),
  flat text check (char_length(flat) between 1 and 20),
  -- Минимум, на который согласен хозяин.
  final_price bigint check (final_price between 1000 and 100000000000),
  note text check (char_length(note) <= 5000)
);
create index object_private_owner on public.object_private (owner_id);

create table public.object_photos (
  id uuid primary key,
  object_id bigint not null references public.objects (id) on delete cascade,
  position smallint not null default 0,
  width smallint not null check (width between 1 and 4000),
  height smallint not null check (height between 1 and 4000),
  created_at timestamptz not null default now()
);
create index object_photos_object on public.object_photos (object_id, position);

-- Права ---------------------------------------------------------------------

/** Полный доступ к объекту: администратор, агент объекта или любой агент, если объект общедоступный. */
create function private.can_edit_object(p_object bigint) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_admin() or (private.is_staff() and exists (
    select 1 from public.objects o where o.id = p_object and (o.agent_id = auth.uid() or o.is_shared)
  ))
$$;

/** Хозяина видят внёсший агент, администратор и все агенты, если общедоступен его объект. */
create function private.can_see_owner(p_owner bigint) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_admin() or (private.is_staff() and (
    exists (select 1 from public.owners w where w.id = p_owner and w.agent_id = auth.uid())
    or exists (
      select 1 from public.object_private x join public.objects o on o.id = x.object_id
      where x.owner_id = p_owner and o.is_shared
    )
  ))
$$;
revoke all on function private.can_edit_object(bigint), private.can_see_owner(bigint) from public, anon;
grant execute on function private.can_edit_object(bigint), private.can_see_owner(bigint) to authenticated, service_role;

alter table public.owners enable row level security;
alter table public.objects enable row level security;
alter table public.object_private enable row level security;
alter table public.object_photos enable row level security;
revoke all on public.owners, public.objects, public.object_private, public.object_photos from anon, authenticated;
-- Пишут только функции ниже. Закрытое и читают только функцией object_closed: при select приблизительный счёт
-- PostgREST (count=planned) идёт мимо RLS, и по нему можно подбирать чужие телефоны и цены.
grant select on public.objects, public.object_photos to authenticated;

create policy "Объекты видят все сотрудники" on public.objects
  for select to authenticated using ((select private.is_staff()));
create policy "Фото видят все сотрудники" on public.object_photos
  for select to authenticated using ((select private.is_staff()));
/** Закрытые данные объектов из списка: только тех, которые можно править. */
create function public.object_closed(p_ids bigint[])
returns table (object_id bigint, house text, entrance text, flat text, final_price bigint, note text,
  owner_id bigint, owner_first_name text, owner_last_name text, owner_phone text, owner_phone2 text)
language sql stable security definer set search_path = ''
as $$
  select x.object_id, x.house, x.entrance, x.flat, x.final_price, x.note, w.id, w.first_name, w.last_name, w.phone, w.phone2
  from public.object_private x
  left join public.owners w on w.id = x.owner_id
  where x.object_id = any (p_ids) and private.can_edit_object(x.object_id)
$$;

-- Запись --------------------------------------------------------------------

/**
 * Создаёт объект (p_id пустой) или правит его вместе с закрытыми данными и хозяином, всё одной транзакцией.
 * p_data: поля objects и object_private по их именам, хозяин в owner_phone, owner_phone2, owner_first_name, owner_last_name.
 */
create function public.save_object(p_id bigint, p_data jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  o public.objects;
  x public.object_private;
  v_agent uuid := auth.uid();
  v_owner bigint;
  v_linked bigint;
  v_phone text := p_data ->> 'owner_phone';
begin
  if p_id is null then
    if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  else
    select b.agent_id into v_agent from public.objects b where b.id = p_id for update;
    if not found or not private.can_edit_object(p_id) then raise exception 'forbidden' using errcode = '42501'; end if;
    select b.owner_id into v_linked from public.object_private b where b.object_id = p_id;
  end if;

  -- Служебное из данных не берётся: номер, агента, общедоступность и статус меняют отдельно.
  o := jsonb_populate_record(null::public.objects, p_data - array['id', 'agent_id', 'is_shared', 'status', 'created_at', 'updated_at', 'updated_by']);
  x := jsonb_populate_record(null::public.object_private, p_data - array['object_id', 'owner_id']);

  if v_phone is not null then
    select w.id into v_owner from public.owners w where w.agent_id = v_agent and w.phone = v_phone;
    if v_owner is null then
      insert into public.owners (agent_id, phone, phone2, first_name, last_name)
        values (v_agent, v_phone, p_data ->> 'owner_phone2', p_data ->> 'owner_first_name', p_data ->> 'owner_last_name')
        on conflict (agent_id, phone) do update set updated_at = now()
        returning id into v_owner;
    else
      -- Коллега, который правит общедоступный объект, не может подставить телефон и так открыть чужого хозяина.
      if v_owner is distinct from v_linked and v_agent <> auth.uid() and not private.can_see_owner(v_owner) then
        raise exception 'owner_hidden' using errcode = '42501';
      end if;
      -- Тот же хозяин у объекта: форма показывала его целиком, пустое значит стёрли. Найден по телефону: пустое не стирает.
      update public.owners w set
        first_name = case when v_owner = v_linked then p_data ->> 'owner_first_name' else coalesce(p_data ->> 'owner_first_name', w.first_name) end,
        last_name = case when v_owner = v_linked then p_data ->> 'owner_last_name' else coalesce(p_data ->> 'owner_last_name', w.last_name) end,
        phone2 = case when v_owner = v_linked then p_data ->> 'owner_phone2' else coalesce(p_data ->> 'owner_phone2', w.phone2) end,
        updated_at = now()
        where w.id = v_owner;
    end if;
  end if;

  if p_id is null then
    insert into public.objects (agent_id, deal, kind, district, complex, street, landmark, rooms, floor, floors, area, kitchen_area,
        year, ceiling, housing_class, building, renovation, furniture, bathroom, lift, exchange, features, appliances, tenants,
        utilities, available_from, price, deposit, description, updated_by)
      values (v_agent, o.deal, coalesce(o.kind, 'flat'), o.district, o.complex, o.street, o.landmark, o.rooms, o.floor, o.floors, o.area, o.kitchen_area,
        o.year, o.ceiling, o.housing_class, o.building, o.renovation, o.furniture, o.bathroom, o.lift, o.exchange,
        coalesce(o.features, '{}'), coalesce(o.appliances, '{}'), coalesce(o.tenants, '{}'),
        o.utilities, o.available_from, o.price, o.deposit, o.description, auth.uid())
      returning id into p_id;
    insert into public.object_private (object_id, owner_id, house, entrance, flat, final_price, note)
      values (p_id, v_owner, x.house, x.entrance, x.flat, x.final_price, x.note);
  else
    -- Продажа и аренда это разные записи, поэтому deal у готового объекта не меняется.
    update public.objects b set
        district = o.district, complex = o.complex, street = o.street, landmark = o.landmark, rooms = o.rooms,
        floor = o.floor, floors = o.floors, area = o.area, kitchen_area = o.kitchen_area, year = o.year, ceiling = o.ceiling,
        housing_class = o.housing_class, building = o.building, renovation = o.renovation, furniture = o.furniture,
        bathroom = o.bathroom, lift = o.lift, exchange = o.exchange, features = coalesce(o.features, '{}'),
        appliances = coalesce(o.appliances, '{}'), tenants = coalesce(o.tenants, '{}'), utilities = o.utilities,
        available_from = o.available_from, price = o.price, deposit = o.deposit, description = o.description,
        updated_at = now(), updated_by = auth.uid()
      where b.id = p_id;
    update public.object_private b set
        owner_id = coalesce(v_owner, b.owner_id), house = x.house, entrance = x.entrance, flat = x.flat,
        final_price = x.final_price, note = x.note
      where b.object_id = p_id;
  end if;
  return p_id;
end
$$;

create function public.set_object_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_edit_object(p_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.objects set status = p_status, updated_at = now(), updated_by = auth.uid() where id = p_id;
end
$$;

create function public.set_object_shared(p_id bigint, p_shared boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.objects set is_shared = p_shared, updated_at = now(), updated_by = auth.uid() where id = p_id;
end
$$;

/**
 * Есть ли хозяин с таким телефоном. Видимого отдаёт с именем, у чужого только имя коллеги, который его ведёт.
 */
create function public.find_owner(p_phone text)
returns table (first_name text, last_name text, phone2 text, agent_id uuid, agent_name text, visible boolean)
language sql stable security definer set search_path = ''
as $$
  select case when v.ok then w.first_name end, case when v.ok then w.last_name end, case when v.ok then w.phone2 end,
    p.id, p.full_name, v.ok
  from public.owners w
  join public.profiles p on p.id = w.agent_id
  cross join lateral (select private.can_see_owner(w.id) as ok) v
  where w.phone = p_phone and private.is_staff()
  order by (w.agent_id = auth.uid()) desc, v.ok desc, w.id
$$;

-- Фото ----------------------------------------------------------------------

/** Файлы уже загружены: <объект>/<id>.jpg и уменьшенный <id>_s.jpg. */
create function public.add_photo(p_object bigint, p_id uuid, p_width int, p_height int) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_count int;
begin
  if not private.can_edit_object(p_object) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.objects o where o.id = p_object for update;
  select count(*) into v_count from public.object_photos f where f.object_id = p_object;
  if v_count >= 30 then raise exception 'too_many_photos' using errcode = '22023'; end if;
  insert into public.object_photos (id, object_id, position, width, height)
    values (p_id, p_object, (select coalesce(max(f.position) + 1, 0) from public.object_photos f where f.object_id = p_object), p_width, p_height);
  update public.objects set updated_at = now(), updated_by = auth.uid() where id = p_object;
end
$$;

/** Новый порядок, первое фото главное. */
create function public.order_photos(p_object bigint, p_ids uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_edit_object(p_object) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.object_photos f set position = n.i
    from unnest(p_ids) with ordinality as n(id, i) where f.id = n.id and f.object_id = p_object;
end
$$;

create function public.remove_photo(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_object bigint;
begin
  select f.object_id into v_object from public.object_photos f where f.id = p_id;
  if not found or not private.can_edit_object(v_object) then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.object_photos where id = p_id;
end
$$;

-- execute для authenticated и public по умолчанию закрыт предыдущей миграцией.
grant execute on function public.object_closed(bigint[]), public.save_object(bigint, jsonb), public.set_object_status(bigint, text), public.set_object_shared(bigint, boolean),
  public.find_owner(text), public.add_photo(bigint, uuid, int, int), public.order_photos(bigint, uuid[]), public.remove_photo(uuid)
  to authenticated;

-- Публичный бакет: фото открыты и на сайте, а имя файла не угадать.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('photos', 'photos', true, 2097152, array['image/jpeg']);

/** Путь «1001/<uuid>.jpg» или «1001/<uuid>_s.jpg» ведёт к объекту, который можно править. */
create function private.can_edit_photo_file(p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when p_name ~ '^\d{1,15}/[0-9a-f-]{36}(_s)?\.jpg$'
    then private.can_edit_object(split_part(p_name, '/', 1)::bigint) else false end
$$;
revoke all on function private.can_edit_photo_file(text) from public, anon;
grant execute on function private.can_edit_photo_file(text) to authenticated, service_role;

create policy "Фото загружает тот, кто правит объект" on storage.objects
  for insert to authenticated with check (bucket_id = 'photos' and private.can_edit_photo_file(name));
create policy "Фото удаляет тот, кто правит объект" on storage.objects
  for delete to authenticated using (bucket_id = 'photos' and private.can_edit_photo_file(name));
-- Без чтения Storage не находит файл, который удаляют.
create policy "Файл фото находит тот, кто правит объект" on storage.objects
  for select to authenticated using (bucket_id = 'photos' and private.can_edit_photo_file(name));
