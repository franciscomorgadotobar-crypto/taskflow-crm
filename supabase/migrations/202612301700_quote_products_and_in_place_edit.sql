-- Cotizaciones por producto (OTS, Neoff, Defender) y edición sobre la misma versión.
-- No modifica cotizaciones, líneas ni precios existentes. save_quote y quote_preview
-- se conservan para las pantallas que aún tengan la versión anterior del CRM abierta.

alter table public.price_lists add column if not exists product text not null default 'ots';
alter table public.price_lists drop constraint if exists price_lists_product_check;
alter table public.price_lists add constraint price_lists_product_check check (product in ('ots','neoff','defender'));
-- Cada producto tiene su propia lista predefinida.
drop index if exists public.price_lists_one_default_per_org;
create unique index if not exists price_lists_one_default_per_product
  on public.price_lists (organization_id, product) where is_default;

-- Clasificar sin tocar updated_at de las listas.
alter table public.price_lists disable trigger user;
update public.price_lists set product = 'defender' where name ilike 'TaskFlow Defender%' and product <> 'defender';
alter table public.price_lists enable trigger user;

-- Alcance de Defender (usuarios, locales, cobro, modalidad, plazo de entrega).
alter table public.quotes add column if not exists product_config jsonb not null default '{}'::jsonb;

-- Defender suma decimales exactos: redondear cada cuota a dos decimales altera el contrato.
do $$
declare
  v_def text := pg_get_functiondef('internal.quote_compute(text,numeric,integer,jsonb,jsonb)'::regprocedure);
  v_a text := '    v_prec := 12;
  end if;
';
  v_b text := '    v_prec := 12;
  elsif p_currency = ''UF'' and exists (select 1 from jsonb_array_elements(coalesce(p_lines,''[]''::jsonb)) x
                                      where left(x->>''code'', 4) = ''DEF_'') then
    v_defender := true;
    v_prec := 12;
  end if;
';
begin
  if position('left(x->>''code'', 4) = ''DEF_''' in v_def) = 0 then
    if position(v_a in v_def) = 0 then raise exception 'quote_compute cambió; revisa la migración'; end if;
    execute replace(v_def, v_a, v_b);
  end if;
end $$;

/** Calcula una cotización. Las líneas con keep_item_id conservan el precio con que se guardaron. */
create or replace function internal.quote_build(p_quote jsonb, p_items jsonb, p_discounts jsonb, p_source_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $fn$
declare
  v_org uuid := internal.my_org();
  v_currency text := nullif(p_quote->>'currency', '');
  v_uf numeric := nullif(p_quote->>'uf_value', '')::numeric;
  v_usd numeric := nullif(p_quote->>'usd_value', '')::numeric;
  v_months integer := nullif(p_quote->>'contract_months', '')::integer;
  v_list_id uuid := nullif(p_quote->>'price_list_id', '')::uuid;
  v_absorb boolean := coalesce((p_quote->>'absorb_iva')::boolean, false);
  v_single boolean := coalesce(p_quote->'product_config'->>'billing', '') = 'unico';
  v_list public.price_lists%rowtype;
  v_src public.quotes%rowtype;
  v_item public.quote_items%rowtype;
  v_x jsonb; v_ord bigint; v_line jsonb; v_lines jsonb := '[]'::jsonb;
  v_base numeric; v_unit numeric; v_sw boolean; v_n integer; v_qty numeric; v_code text;
  v_calc jsonb;
begin
  if v_months is null or v_months < 1 or v_months > 120 then
    raise exception 'Los meses de contrato deben estar entre 1 y 120';
  end if;
  if v_absorb and v_currency is distinct from 'USD' then
    raise exception 'La absorción de IVA solo se permite al cotizar en USD';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agrega al menos una línea de servicio';
  end if;
  select * into v_list from public.price_lists where id = v_list_id and organization_id = v_org;
  if not found then raise exception 'Lista de precios no disponible'; end if;
  if p_source_id is not null then
    select * into v_src from public.quotes where id = p_source_id and organization_id = v_org;
    if not found then raise exception 'Cotización base no encontrada o sin acceso'; end if;
    if (v_src.lead_id is not null and not internal.can_see_lead(v_src.lead_id))
       or (v_src.lead_id is null and not (internal.can_manage_all() or v_src.owner_id = auth.uid())) then
      raise exception 'Cotización base no encontrada o sin acceso';
    end if;
  end if;

  for v_x, v_ord in select t.e, t.o from jsonb_array_elements(p_items) with ordinality as t(e, o)
  loop
    if nullif(v_x->>'keep_item_id', '') is not null then
      select * into v_item from public.quote_items
       where id = (v_x->>'keep_item_id')::uuid and quote_id = v_src.id;
      if not found then raise exception 'La línea % no pertenece a la cotización que estás editando', v_ord; end if;
      if v_src.currency is distinct from v_currency or v_src.absorb_iva or v_absorb
         or v_src.price_list_id is distinct from v_list_id then
        raise exception 'Al cambiar la moneda, el IVA o la lista se usan los precios de la lista vigente';
      end if;
      v_line := jsonb_build_object(
        'ref', coalesce(nullif(btrim(v_x->>'ref'), ''), v_ord::text),
        'price_list_item_id', v_item.price_list_item_id, 'code', v_item.code, 'name', v_item.name,
        'description', v_item.description, 'periodicity', v_item.periodicity,
        'quantity', nullif(v_x->>'quantity', '')::numeric,
        'list_price', v_item.list_price, 'list_currency', v_item.list_currency, 'unit_price', v_item.unit_price);
    else
      v_line := internal.quote_resolve_lines_usd(v_list_id, v_currency, v_uf, v_usd,
        jsonb_build_array(v_x || jsonb_build_object('ref', coalesce(nullif(btrim(v_x->>'ref'), ''), v_ord::text)))) -> 0;
      v_line := v_line || jsonb_build_object('description', coalesce(
        (select i.description from public.price_list_items i where i.id = (v_line->>'price_list_item_id')::uuid), ''));
      v_item := null;
    end if;

    -- Defender: la lista guarda hardware, etiquetas e implementación en 12 cuotas y el software por mes.
    -- El valor base se reparte en el plazo del contrato o se cobra completo en un pago único.
    if v_list.product = 'defender' then
      v_code := coalesce(v_line->>'code', '');
      if v_currency is distinct from 'UF' then raise exception 'Defender se cotiza en UF'; end if;
      if left(v_code, 4) = 'DEF_' then
        v_sw := left(v_code, 7) = 'DEF_SW_';
        v_unit := (v_line->>'unit_price')::numeric;
        v_base := round(case
          when v_item.id is null then case when v_sw then v_unit else v_unit * 12 end
          when v_item.periodicity = 'unico' then case when v_sw then v_unit / v_src.contract_months else v_unit end
          else case when v_sw then v_unit else v_unit * v_src.contract_months end
        end, 6);
        v_line := v_line || jsonb_build_object(
          'periodicity', case when v_single then 'unico' else 'mensual' end,
          'list_price', v_base, 'list_currency', 'UF',
          'unit_price', case
            when v_single then case when v_sw then v_base * v_months else v_base end
            else case when v_sw then v_base else round(v_base / v_months, 10) end end);
      end if;
    end if;
    v_lines := v_lines || jsonb_build_array(v_line);
  end loop;

  if v_list.product = 'defender' and exists (select 1 from jsonb_array_elements(v_lines) x where left(x->>'code', 4) = 'DEF_') then
    if exists (select 1 from jsonb_array_elements(v_lines) x group by x->>'code' having count(*) > 1) then
      raise exception 'No dupliques conceptos de Defender';
    end if;
    if exists (select 1 from jsonb_array_elements(v_lines) x where (x->>'quantity')::numeric <> trunc((x->>'quantity')::numeric)) then
      raise exception 'Defender usa cantidades enteras';
    end if;
    select count(*), max((x->>'quantity')::numeric), max(x->>'code') into v_n, v_qty, v_code
      from jsonb_array_elements(v_lines) x where left(x->>'code', 7) = 'DEF_SW_';
    if v_n <> 1 or v_qty is null or v_code <> ('DEF_SW_' ||
       case when v_qty <= 100 then '001_100' when v_qty <= 500 then '101_500' else '501_PLUS' end) then
      raise exception 'El tramo de software debe corresponder al total de usuarios activos';
    end if;
  end if;

  v_calc := internal.quote_compute(v_currency, 0.19, v_months, v_lines, coalesce(p_discounts, '[]'::jsonb));
  if v_absorb then return internal.quote_absorb_result(v_calc, v_lines); end if;
  return v_calc || jsonb_build_object('items', v_lines);
end;
$fn$;
revoke all on function internal.quote_build(jsonb, jsonb, jsonb, uuid) from public;

create or replace function public.quote_preview_v2(p_quote jsonb, p_items jsonb, p_discounts jsonb default '[]'::jsonb, p_quote_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $fn$
begin
  if auth.uid() is null or internal.my_org() is null then raise exception 'Sesión sin organización activa'; end if;
  return internal.quote_build(p_quote, p_items, p_discounts, p_quote_id);
end;
$fn$;

/**
 * p_mode: new (número propio), edit (misma versión), version (reemplaza a la vigente)
 * o alternative (otra opción para el mismo cliente, con número propio).
 */
create or replace function public.save_quote_v2(p_mode text, p_quote jsonb, p_items jsonb, p_discounts jsonb default '[]'::jsonb, p_quote_id uuid default null)
returns jsonb language plpgsql security definer set search_path to '' as $fn$
declare
  v_uid uuid := auth.uid();
  v_org uuid := internal.my_org();
  v_src public.quotes%rowtype;
  v_origin public.quotes%rowtype;
  v_id uuid := gen_random_uuid();
  v_root uuid; v_alt uuid; v_version integer := 1; v_number text; v_status text := 'borrador';
  v_lead uuid; v_owner uuid := v_uid; v_owner_name text; v_seller text := nullif(btrim(coalesce(p_quote->>'seller_name', '')), '');
  v_client jsonb := coalesce(p_quote->'client_snapshot', '{}'::jsonb);
  v_date date := coalesce(nullif(p_quote->>'quote_date', '')::date, current_date);
  v_valid date := nullif(p_quote->>'valid_until', '')::date;
  v_method text := nullif(p_quote->>'payment_method', '');
  v_terms text := nullif(p_quote->>'payment_terms', '');
  v_list uuid := nullif(p_quote->>'price_list_id', '')::uuid;
  v_absorb boolean := coalesce((p_quote->>'absorb_iva')::boolean, false);
  v_config jsonb := coalesce(p_quote->'product_config', '{}'::jsonb);
  v_calc jsonb; v_line jsonb; v_cl jsonb; v_ord bigint; v_item uuid; v_ids jsonb := '{}'::jsonb;
begin
  if v_uid is null or v_org is null or coalesce(internal.my_role() in ('super','admin','comercial'), false) is not true then
    raise exception 'No tienes permiso para guardar cotizaciones';
  end if;
  if p_mode is null or p_mode not in ('new','edit','version','alternative') then raise exception 'Acción no válida'; end if;
  if (p_mode = 'new') <> (p_quote_id is null) then raise exception 'Falta indicar la cotización de origen'; end if;
  if v_method is null or v_method not in ('transferencia','pac','pat') then raise exception 'Selecciona la forma de pago'; end if;
  if v_terms is null or v_terms not in ('5_dias_habiles','30_dias','60_dias') then raise exception 'Selecciona la condición de pago'; end if;
  if v_valid is not null and v_valid < v_date then raise exception 'El vencimiento no puede ser anterior a la fecha de la cotización'; end if;
  if jsonb_typeof(v_config) <> 'object' then raise exception 'Configuración no válida'; end if;

  if p_mode <> 'new' then
    select * into v_src from public.quotes where id = p_quote_id and organization_id = v_org for update;
    if not found then raise exception 'Cotización no encontrada o sin acceso'; end if;
    if not v_src.is_current then raise exception 'Solo se puede trabajar sobre la versión vigente'; end if;
    if (v_src.lead_id is not null and not internal.can_edit_lead(v_src.lead_id))
       or not (internal.can_manage_all() or v_src.owner_id = v_uid) then
      raise exception 'No tienes permiso para editar esta cotización';
    end if;
    if nullif(p_quote->>'expected_updated_at', '') is not null
       and (p_quote->>'expected_updated_at')::timestamptz <> v_src.updated_at then
      raise exception 'Alguien modificó esta cotización mientras la editabas. Ciérrala y vuelve a abrirla para no perder esos cambios.';
    end if;
    v_lead := v_src.lead_id;
  else
    v_lead := nullif(p_quote->>'lead_id', '')::uuid;
    if v_lead is not null and not internal.can_edit_lead(v_lead) then
      raise exception 'Oportunidad no encontrada o sin permiso de edición';
    end if;
  end if;

  if p_mode = 'edit' then
    if v_src.status = 'aceptada' then raise exception 'Una cotización aceptada no se modifica. Crea una versión nueva.'; end if;
    v_id := v_src.id; v_number := v_src.number; v_version := v_src.version; v_status := v_src.status; v_root := v_src.root_id;
  elsif p_mode = 'version' then
    v_root := coalesce(v_src.root_id, v_src.id); v_number := v_src.number; v_owner := v_src.owner_id; v_alt := v_src.alternative_of_root_id;
    select max(q.version) + 1 into v_version from public.quotes q where coalesce(q.root_id, q.id) = v_root;
  elsif p_mode = 'alternative' then
    v_alt := coalesce(v_src.alternative_of_root_id, v_src.root_id, v_src.id);
    select * into v_origin from public.quotes where id = v_alt and organization_id = v_org;
    if not found or v_origin.lead_id is distinct from v_lead then
      raise exception 'La alternativa debe pertenecer al mismo cliente que la original';
    end if;
    -- La alternativa es para la misma empresa; el contacto sí puede cambiar.
    v_client := v_client || jsonb_build_object('company', coalesce(v_src.client_snapshot->>'company', ''));
  end if;
  if v_lead is null and btrim(coalesce(v_client->>'company', '')) = '' then
    raise exception 'Ingresa el nombre o razón social de la empresa';
  end if;

  v_calc := internal.quote_build(p_quote, p_items, p_discounts, p_quote_id);
  if v_number is null then v_number := internal.next_quote_number(v_org, v_date); end if;
  select coalesce(nullif(p.name, ''), p.email, '') into v_owner_name from public.profiles p where p.id = v_owner;
  v_seller := coalesce(v_seller, nullif(btrim(v_src.seller_name), ''), nullif(btrim(v_owner_name), ''), 'Vendedor no indicado');
  if char_length(v_seller) > 120 then raise exception 'El nombre del vendedor no puede superar 120 caracteres'; end if;

  if p_mode = 'edit' then
    update public.quotes set
      seller_name = v_seller, client_snapshot = v_client, notes = coalesce(p_quote->>'notes', ''),
      valid_until = v_valid, quote_date = v_date, contract_months = (p_quote->>'contract_months')::integer,
      price_list_id = v_list, currency = p_quote->>'currency', absorb_iva = v_absorb,
      uf_value = nullif(p_quote->>'uf_value', '')::numeric, uf_date = nullif(p_quote->>'uf_date', '')::date,
      usd_value = nullif(p_quote->>'usd_value', '')::numeric, usd_date = nullif(p_quote->>'usd_date', '')::date,
      payment_method = v_method, payment_terms = v_terms, product_config = v_config,
      iva_rate = (v_calc->>'iva_rate')::numeric, totals = v_calc - 'lines' - 'items',
      subtotal_neto = (v_calc->'contract'->>'net')::numeric, iva = (v_calc->'contract'->>'iva')::numeric,
      total = (v_calc->'contract'->>'total')::numeric,
      issuer_snapshot = case when price_list_id is distinct from v_list
        then coalesce((select l.issuer_profile from public.price_lists l where l.id = v_list), '{}'::jsonb) else issuer_snapshot end,
      commercial_snapshot = case when price_list_id is distinct from v_list
        then coalesce((select l.commercial_info from public.price_lists l where l.id = v_list), '[]'::jsonb) else commercial_snapshot end
    where id = v_id;
    delete from public.quote_discounts where quote_id = v_id;
    delete from public.quote_items where quote_id = v_id;
  else
    if p_mode = 'version' then update public.quotes set is_current = false where id = v_src.id; end if;
    insert into public.quotes (
      id, organization_id, root_id, alternative_of_root_id, version, is_current, lead_id, owner_id, owner_name, seller_name, status,
      client_snapshot, notes, valid_until, quote_date, contract_months, number, price_list_id, currency, absorb_iva,
      uf_value, uf_date, usd_value, usd_date, payment_method, payment_terms, product_config, iva_rate, totals, subtotal_neto, iva, total
    ) values (
      v_id, v_org, v_root, v_alt, v_version, true, v_lead, v_owner, coalesce(v_owner_name, ''), v_seller, v_status,
      v_client, coalesce(p_quote->>'notes', ''), v_valid, v_date, (p_quote->>'contract_months')::integer, v_number, v_list, p_quote->>'currency', v_absorb,
      nullif(p_quote->>'uf_value', '')::numeric, nullif(p_quote->>'uf_date', '')::date,
      nullif(p_quote->>'usd_value', '')::numeric, nullif(p_quote->>'usd_date', '')::date,
      v_method, v_terms, v_config, (v_calc->>'iva_rate')::numeric, v_calc - 'lines' - 'items',
      (v_calc->'contract'->>'net')::numeric, (v_calc->'contract'->>'iva')::numeric, (v_calc->'contract'->>'total')::numeric
    );
  end if;

  for v_line, v_ord in select t.e, t.o from jsonb_array_elements(v_calc->'items') with ordinality as t(e, o)
  loop
    select c.value into v_cl from jsonb_array_elements(v_calc->'lines') as c(value) where c.value->>'ref' = v_line->>'ref';
    v_item := gen_random_uuid();
    insert into public.quote_items (
      id, quote_id, price_list_item_id, code, name, description, unit, quantity, unit_price,
      subtotal, discount, total, discount_months, periodicity, list_price, list_currency, position
    ) values (
      v_item, v_id, (v_line->>'price_list_item_id')::uuid, v_line->>'code', v_line->>'name', coalesce(v_line->>'description', ''), 'unidad',
      (v_line->>'quantity')::numeric, (v_line->>'unit_price')::numeric, (v_cl->>'subtotal')::numeric, (v_cl->>'discount')::numeric,
      (v_cl->>'total')::numeric, (v_cl->>'discount_months')::integer, v_line->>'periodicity',
      (v_line->>'list_price')::numeric, v_line->>'list_currency', (v_ord - 1)::integer
    );
    v_ids := v_ids || jsonb_build_object(v_line->>'ref', v_item);
  end loop;

  insert into public.quote_discounts (quote_id, position, scope, quote_item_id, kind, value, months)
  select v_id, (t.o - 1)::integer, t.d->>'scope',
    case when t.d->>'scope' = 'line' then (v_ids->>(t.d->>'item_ref'))::uuid end, t.d->>'kind',
    case when t.d->>'kind' = 'free' then 0 else coalesce(nullif(t.d->>'value', '')::numeric, 0) end,
    nullif(t.d->>'months', '')::integer
  from jsonb_array_elements(coalesce(p_discounts, '[]'::jsonb)) with ordinality as t(d, o);

  return jsonb_build_object('id', v_id, 'root_id', coalesce(v_root, v_id), 'version', v_version, 'number', v_number, 'mode', p_mode);
end;
$fn$;

/** Elimina la cotización completa, con todas sus versiones. Las alternativas quedan. */
create or replace function public.delete_quote_all(p_quote_id uuid)
returns integer language plpgsql security definer set search_path to '' as $fn$
declare
  v_org uuid := internal.my_org();
  v_quote public.quotes%rowtype;
  v_root uuid; v_new uuid; v_ids uuid[];
begin
  select * into v_quote from public.quotes where id = p_quote_id and organization_id = v_org for update;
  if not found then raise exception 'Cotización no encontrada o sin acceso'; end if;
  if coalesce(internal.my_role() in ('super','admin','comercial'), false) is not true
     or (v_quote.lead_id is not null and not internal.can_edit_lead(v_quote.lead_id))
     or not (internal.can_manage_all() or v_quote.owner_id = auth.uid()) then
    raise exception 'No tienes permiso para eliminar esta cotización';
  end if;
  v_root := coalesce(v_quote.root_id, v_quote.id);
  select array_agg(id) into v_ids from public.quotes where organization_id = v_org and coalesce(root_id, id) = v_root;
  -- Si era el origen de varias alternativas, siguen agrupadas bajo la primera de ellas.
  select id into v_new from public.quotes where alternative_of_root_id = v_root and root_id is null order by created_at limit 1;
  if v_new is not null then
    update public.quotes set alternative_of_root_id = null where alternative_of_root_id = v_root and coalesce(root_id, id) = v_new;
    update public.quotes set alternative_of_root_id = v_new where alternative_of_root_id = v_root;
  end if;
  delete from public.quotes where id = any(v_ids);
  return array_length(v_ids, 1);
end;
$fn$;

revoke all on function public.quote_preview_v2(jsonb, jsonb, jsonb, uuid) from public, anon;
revoke all on function public.save_quote_v2(text, jsonb, jsonb, jsonb, uuid) from public, anon;
revoke all on function public.delete_quote_all(uuid) from public, anon;
grant execute on function public.quote_preview_v2(jsonb, jsonb, jsonb, uuid) to authenticated, service_role;
grant execute on function public.save_quote_v2(text, jsonb, jsonb, jsonb, uuid) to authenticated, service_role;
grant execute on function public.delete_quote_all(uuid) to authenticated, service_role;
