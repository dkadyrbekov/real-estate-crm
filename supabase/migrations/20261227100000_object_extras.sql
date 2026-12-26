-- Видео, документы и ссылки объекта. Видео видят все сотрудники и сайт, документы и ссылки только те, кто правит объект.

create table public.object_extras (
  id uuid primary key default gen_random_uuid(),
  object_id bigint not null references public.objects (id) on delete cascade,
  kind text not null check (kind in ('video', 'document', 'link')),
  name text check (char_length(name) between 1 and 200),
  -- У файла: расширение и размер. Лежит он в бакете своего вида: <объект>/<id>.<ext>.
  ext text,
  size bigint,
  url text check (char_length(url) <= 2000 and url ~* '^https?://[^\s/]+\.[^\s]+$'),
  created_at timestamptz not null default now(),
  check (case kind when 'link' then url is not null and ext is null and size is null else url is null and ext is not null and size is not null end)
);
create index object_extras_object on public.object_extras (object_id, created_at);

-- Таблица закрыта целиком: читают и пишут только функции ниже.
alter table public.object_extras enable row level security;
revoke all on public.object_extras from public, anon, authenticated;

create function public.object_extras_of(p_object bigint)
returns table (id uuid, kind text, name text, ext text, size bigint, url text)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.kind, e.name, e.ext, e.size, e.url
  from public.object_extras e
  where e.object_id = p_object and private.is_staff() and (e.kind = 'video' or private.can_edit_object(p_object))
  order by e.created_at, e.id
$$;

/** Видео активного объекта для сайта. */
create function public.site_videos(p_object bigint)
returns table (id uuid, ext text)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.ext
  from public.object_extras e join public.objects o on o.id = e.object_id
  where e.object_id = p_object and e.kind = 'video' and o.status = 'active'
  order by e.created_at, e.id
$$;

/** Общая часть: права, предел на объект и отметка об изменении. */
create function private.before_extra(p_object bigint, p_kind text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_edit_object(p_object) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.objects o where o.id = p_object for update;
  if (select count(*) from public.object_extras e where e.object_id = p_object and e.kind = p_kind) >= (case p_kind when 'video' then 5 else 20 end) then
    raise exception 'too_many_extras' using errcode = '22023';
  end if;
  update public.objects set updated_at = now(), updated_by = auth.uid() where id = p_object;
end
$$;
revoke all on function private.before_extra(bigint, text) from public, anon, authenticated;

/** Файл уже загружен. Размер берём у хранилища, а не со слов браузера. */
create function public.add_file(p_object bigint, p_id uuid, p_kind text, p_ext text, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_size bigint;
begin
  if p_kind is null or p_kind not in ('video', 'document') then raise exception 'bad_kind' using errcode = '22023'; end if;
  perform private.before_extra(p_object, p_kind);
  select (s.metadata ->> 'size')::bigint into v_size from storage.objects s
    where s.bucket_id = p_kind || 's' and s.name = p_object || '/' || p_id || '.' || p_ext;
  if v_size is null then raise exception 'no_file' using errcode = '22023'; end if;
  insert into public.object_extras (id, object_id, kind, name, ext, size) values (p_id, p_object, p_kind, left(nullif(btrim(p_name), ''), 200), p_ext, v_size);
end
$$;

create function public.add_link(p_object bigint, p_url text, p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.before_extra(p_object, 'link');
  insert into public.object_extras (object_id, kind, name, url) values (p_object, 'link', left(nullif(btrim(p_name), ''), 200), btrim(p_url)) returning id into v_id;
  return v_id;
end
$$;

/** Возвращает, какой файл после этого убрать из хранилища. У ссылки файла нет. */
create function public.remove_extra(p_id uuid) returns table (bucket text, path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v public.object_extras;
begin
  select * into v from public.object_extras e where e.id = p_id;
  if not found or not private.can_edit_object(v.object_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.object_extras e where e.id = p_id;
  update public.objects o set updated_at = now(), updated_by = auth.uid() where o.id = v.object_id;
  if v.kind <> 'link' then return query select v.kind || 's', v.object_id || '/' || v.id || '.' || v.ext; end if;
end
$$;

revoke all on function public.object_extras_of(bigint), public.site_videos(bigint), public.add_file(bigint, uuid, text, text, text),
  public.add_link(bigint, text, text), public.remove_extra(uuid) from public, anon;
grant execute on function public.object_extras_of(bigint), public.site_videos(bigint), public.add_file(bigint, uuid, text, text, text),
  public.add_link(bigint, text, text), public.remove_extra(uuid) to authenticated;
grant execute on function public.site_videos(bigint) to anon;

-- Хранилище. Видео открыты, как фото: имя файла не угадать. Документы закрыты, их отдают по разовой ссылке.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('videos', 'videos', true, 52428800, array['video/mp4', 'video/quicktime', 'video/webm']),
  ('documents', 'documents', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);

/** Путь «1001/<uuid>.<ext>» ведёт к объекту, который можно править. */
create function private.can_edit_extra_file(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when p_name ~ ('^\d{1,15}/[0-9a-f-]{36}\.(' || case p_bucket when 'videos' then 'mp4|mov|webm' when 'documents' then 'pdf|jpg|png|webp|heic|doc|docx|xls|xlsx' end || ')$')
    then private.can_edit_object(split_part(p_name, '/', 1)::bigint) else false end
$$;
revoke all on function private.can_edit_extra_file(text, text) from public, anon;
grant execute on function private.can_edit_extra_file(text, text) to authenticated, service_role;

create policy "Видео и документы загружает тот, кто правит объект" on storage.objects
  for insert to authenticated with check (bucket_id in ('videos', 'documents') and private.can_edit_extra_file(bucket_id, name));
create policy "Видео и документы удаляет тот, кто правит объект" on storage.objects
  for delete to authenticated using (bucket_id in ('videos', 'documents') and private.can_edit_extra_file(bucket_id, name));
-- Читает документ тоже только он. Видео здесь нужно, чтобы Storage нашёл удаляемый файл.
create policy "Видео и документы находит тот, кто правит объект" on storage.objects
  for select to authenticated using (bucket_id in ('videos', 'documents') and private.can_edit_extra_file(bucket_id, name));
