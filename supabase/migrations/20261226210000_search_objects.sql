-- Каталог CRM: поиск и фильтр «не последний этаж».

alter table public.objects add column last_floor boolean generated always as (floor = floors) stored;

/**
 * Объекты, где нашлось каждое слово запроса. Открытые поля ищутся у всех объектов,
 * дом, квартира, хозяин и заметка только у тех, которые можно править.
 * Сначала закрытое своих объектов отбирается целиком (materialized), и только потом сравнивается с запросом:
 * иначе по времени ответа видно, есть ли в базе чужой телефон.
 */
create function public.search_objects(p_query text) returns setof public.objects
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_query text := lower(btrim(left(p_query, 100)));
  v_digits text := regexp_replace(v_query, '\D', '', 'g');
  v_national text;
  v_words text[];
  v_me uuid := auth.uid();
  v_admin boolean := private.is_admin();
begin
  if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  -- Телефон целиком или кусок от семи цифр, в любой записи.
  if v_query ~ '^[\d\s()+-]+$' and length(v_digits) >= 7 then
    -- 8 в начале это либо код страны, либо просто цифра из середины номера.
    v_national := case when left(v_digits, 1) = '8' then '7' || substr(v_digits, 2) else v_digits end;
    return query
      with mine as materialized (
        select o.id, concat_ws(' ', w.phone, w.phone2) as phones
        from public.objects o
        join public.object_private x on x.object_id = o.id
        join public.owners w on w.id = x.owner_id
        where v_admin or o.agent_id = v_me or o.is_shared
      ), hit as materialized (
        select m.id from mine m where strpos(m.phones, v_digits) > 0 or strpos(m.phones, v_national) > 0
      )
      select o.* from public.objects o join hit on hit.id = o.id;
    return;
  end if;
  v_words := array(select distinct s from regexp_split_to_table(v_query, '[\s,]+') s where s <> '');
  if cardinality(v_words) = 0 then return; end if;
  return query
    with mine as materialized (
      select o.id, lower(x.house) as house, lower(x.flat) as flat, concat_ws(' ', w.first_name, w.last_name, x.note) as words
      from public.objects o
      join public.object_private x on x.object_id = o.id
      left join public.owners w on w.id = x.owner_id
      where v_admin or o.agent_id = v_me or o.is_shared
    ), hay as materialized (
      select o.id, m.house, m.flat, lower(concat_ws(' ', o.complex, o.street, o.landmark, o.description, m.words)) as words
      from public.objects o left join mine m on m.id = o.id
    ), hit as materialized (
      select h.id from hay h
      where not exists (
        select 1 from unnest(v_words) s
        where not coalesce(h.id::text = s or h.house = s or h.flat = s or strpos(h.words, s) > 0, false)
      )
    )
    select o.* from public.objects o join hit on hit.id = o.id;
end
$$;
grant execute on function public.search_objects(text) to authenticated;
