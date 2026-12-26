-- «В залоге» это сведения о хозяине: гостю не показываем и искать по ним не даём. Остальное в функции прежнее.
create or replace function public.site_objects(p_query text default '')
returns table (id bigint, deal text, district text, complex text, landmark text, rooms smallint, floor smallint, floors smallint,
  last_floor boolean, area numeric, kitchen_area numeric, year smallint, ceiling numeric, housing_class text, building text,
  renovation text, furniture text, bathroom text, lift boolean, exchange boolean, features text[], appliances text[], tenants text[],
  utilities text, available_from date, price bigint, deposit bigint, description text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.deal, o.district, o.complex, o.landmark, o.rooms, o.floor, o.floors, o.last_floor, o.area, o.kitchen_area, o.year,
    o.ceiling, o.housing_class, o.building, o.renovation, o.furniture, o.bathroom, o.lift, o.exchange, array_remove(o.features, 'pledged'), o.appliances,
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
