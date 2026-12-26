-- Публичный сайт: гость без входа видит активные объекты без улицы, агента и всего закрытого.
-- Таблицы для гостя остаются закрытыми, он читает только эти две функции.

/**
 * Активные объекты для сайта. Возвращает только те колонки, которые можно показать гостю, остальные фильтры ставит PostgREST.
 * Поиск идёт по номеру объекта, ЖК, ориентиру и описанию. Улицы в нём нет: иначе её можно было бы подобрать.
 */
create function public.site_objects(p_query text default '')
returns table (id bigint, deal text, district text, complex text, landmark text, rooms smallint, floor smallint, floors smallint,
  last_floor boolean, area numeric, kitchen_area numeric, year smallint, ceiling numeric, housing_class text, building text,
  renovation text, furniture text, bathroom text, lift boolean, exchange boolean, features text[], appliances text[], tenants text[],
  utilities text, available_from date, price bigint, deposit bigint, description text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.deal, o.district, o.complex, o.landmark, o.rooms, o.floor, o.floors, o.last_floor, o.area, o.kitchen_area, o.year,
    o.ceiling, o.housing_class, o.building, o.renovation, o.furniture, o.bathroom, o.lift, o.exchange, o.features, o.appliances,
    o.tenants, o.utilities, o.available_from, o.price, o.deposit, o.description, o.created_at
  from public.objects o
  cross join (
    -- Не больше восьми разных слов, и текст объекта собирается один раз: длинный запрос гостя не должен занимать базу.
    select array(select distinct s from regexp_split_to_table(lower(left(p_query, 100)), '[\s,]+') s where s <> '' limit 8) as words
  ) q
  where o.status = 'active' and (cardinality(q.words) = 0 or exists (
    select 1 from (select lower(concat_ws(' ', o.complex, o.landmark, o.description)) as words offset 0) hay
    where not exists (select 1 from unnest(q.words) s where strpos(hay.words, s) = 0 and o.id::text <> s)
  ))
$$;

/** Фото активных объектов, по порядку. */
create function public.site_photos(p_objects bigint[])
returns table (object_id bigint, id uuid, width smallint, height smallint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if cardinality(p_objects) > 100 then raise exception 'too_many' using errcode = '22023'; end if;
  return query
    select f.object_id, f.id, f.width, f.height
    from public.object_photos f join public.objects o on o.id = f.object_id
    where f.object_id = any (p_objects) and o.status = 'active'
    order by f.object_id, f.position, f.id;
end
$$;

revoke all on function public.site_objects(text), public.site_photos(bigint[]) from public;
grant execute on function public.site_objects(text), public.site_photos(bigint[]) to anon, authenticated;
