-- Смена телефона в объекте не должна переименовывать хозяина, который уже записан с этим телефоном.

/**
 * Создаёт объект (p_id пустой) или правит его вместе с закрытыми данными и хозяином, всё одной транзакцией.
 * p_data: поля objects и object_private по их именам, хозяин в owner_phone, owner_phone2, owner_first_name, owner_last_name.
 */
create or replace function public.save_object(p_id bigint, p_data jsonb) returns bigint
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
      -- Тот же хозяин у объекта: форма показывала его целиком, что в ней, то и верно.
      -- Найден по телефону: в форме могло остаться имя прежнего хозяина, поэтому только дополняем пустое.
      update public.owners w set
        first_name = case when v_owner = v_linked then p_data ->> 'owner_first_name' else coalesce(w.first_name, p_data ->> 'owner_first_name') end,
        last_name = case when v_owner = v_linked then p_data ->> 'owner_last_name' else coalesce(w.last_name, p_data ->> 'owner_last_name') end,
        phone2 = case when v_owner = v_linked then p_data ->> 'owner_phone2' else coalesce(w.phone2, p_data ->> 'owner_phone2') end,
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
