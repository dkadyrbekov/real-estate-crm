-- Каталог CRM: поиск и фильтр «не последний этаж».

alter table public.objects add column last_floor boolean generated always as (floor = floors) stored;

/**
 * Объекты, где нашлось каждое слово запроса. Открытые поля ищутся у всех объектов,
 * дом, квартира, хозяин и заметка только у тех, которые можно править: по чужим ответ такой же, как если бы совпадения не было.
 */
create function public.search_objects(p_query text) returns setof public.objects
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_query text := lower(btrim(left(p_query, 100)));
  v_digits text := regexp_replace(v_query, '\D', '', 'g');
  v_words text[];
begin
  if not private.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  -- Телефон целиком или кусок от семи цифр, в любой записи.
  if v_query ~ '^[\d\s()+-]+$' and length(v_digits) >= 7 then
    if length(v_digits) = 11 and left(v_digits, 1) = '8' then v_digits := '7' || substr(v_digits, 2); end if;
    return query
      select o.* from public.objects o
      join public.object_private x on x.object_id = o.id
      join public.owners w on w.id = x.owner_id
      where (strpos(w.phone, v_digits) > 0 or strpos(w.phone2, v_digits) > 0) and private.can_edit_object(x.object_id);
    return;
  end if;
  v_words := array(select s from regexp_split_to_table(v_query, '[\s,]+') s where s <> '');
  if cardinality(v_words) = 0 then return; end if;
  return query
    select o.*
    from public.objects o
    left join lateral (
      select x.house, x.flat, x.note, w.first_name, w.last_name
      from public.object_private x left join public.owners w on w.id = x.owner_id
      where x.object_id = o.id and private.can_edit_object(o.id)
    ) c on true
    where not exists (
      select 1 from unnest(v_words) s
      where not coalesce(
        o.id::text = s or lower(c.house) = s or lower(c.flat) = s
        or strpos(lower(concat_ws(' ', o.complex, o.street, o.landmark, o.description, c.first_name, c.last_name, c.note)), s) > 0,
        false)
    );
end
$$;
grant execute on function public.search_objects(text) to authenticated;
