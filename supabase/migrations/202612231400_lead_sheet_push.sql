-- Envío de prospectos desde la propia planilla (script de Google), sin compartirla
-- por enlace. La planilla se autentica con una llave; aquí solo queda su huella.
--
-- lead_sheet_import() ahora respeta la etapa y el responsable que la planilla ya
-- tenga para cada prospecto nuevo (hoja "Gestión"). Si no los trae, sigue igual:
-- etapa Lead y turno rotativo.

alter table public.lead_sheet_sources add column push_key_hash text unique;

create or replace function public.lead_sheet_import(p_source_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.lead_sheet_sources%rowtype;
  v_row jsonb;
  v_external text;
  v_email text;
  v_phone_key text;
  v_existing public.leads%rowtype;
  v_lead_id uuid;
  v_owner uuid;
  v_owner_name text;
  v_hint text;
  v_stage text;
  v_n integer;
  v_idx integer;
  v_next integer;
  v_at timestamptz;
  v_company text;
  v_technicians text;
  v_created integer := 0;
  v_linked integer := 0;
  v_known integer := 0;
  v_invalid integer := 0;
  v_summary jsonb;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Las filas deben llegar como arreglo JSON';
  end if;

  -- Con RLS, solo service_role puede bloquear la fila de la fuente.
  select *
    into v_source
    from public.lead_sheet_sources
   where id = p_source_id
   for update;

  if not found then
    raise exception 'Fuente de leads no encontrada';
  end if;

  if not v_source.active then
    return jsonb_build_object('created', 0, 'linked', 0, 'known', 0, 'invalid', 0, 'inactive', true);
  end if;

  v_n := coalesce(array_length(v_source.assignees, 1), 0);
  v_next := case when v_n > 0 then v_source.next_assignee % v_n else 0 end;

  for v_row in
    select r.value
      from jsonb_array_elements(p_rows) with ordinality as r(value, ord)
     order by r.ord
  loop
    v_external := nullif(btrim(coalesce(v_row->>'external_id', '')), '');
    if v_external is null then
      v_invalid := v_invalid + 1;
      continue;
    end if;

    if exists (
      select 1
        from public.lead_sheet_imports i
       where i.organization_id = v_source.organization_id
         and i.external_id = v_external
    ) then
      v_known := v_known + 1;
      continue;
    end if;

    v_email := lower(nullif(btrim(coalesce(v_row->>'email', '')), ''));
    v_phone_key := right(regexp_replace(coalesce(v_row->>'phone', ''), '\D', '', 'g'), 9);
    if length(v_phone_key) < 8 then
      v_phone_key := null;
    end if;
    v_company := coalesce(
      nullif(btrim(coalesce(v_row->>'company', '')), ''),
      nullif(btrim(coalesce(v_row->>'contact', '')), '')
    );

    if v_email is null and v_phone_key is null and v_company is null then
      v_invalid := v_invalid + 1;
      continue;
    end if;

    begin
      v_at := nullif(v_row->>'created_at', '')::timestamptz;
    exception when others then
      v_at := null;
    end;
    v_at := coalesce(v_at, now());

    -- Misma persona ya registrada en el CRM (por correo o teléfono): no duplicar.
    select l.*
      into v_existing
      from public.leads l
     where l.organization_id = v_source.organization_id
       and (
         (v_email is not null and lower(btrim(l.email)) = v_email)
         or (v_phone_key is not null and right(regexp_replace(l.phone, '\D', '', 'g'), 9) = v_phone_key)
       )
     order by l.created_at
     limit 1;

    if found then
      insert into public.activities (
        organization_id, lead_id, company, type, date, owner_id, owner_name, detail, system
      )
      values (
        v_source.organization_id,
        v_existing.id,
        v_existing.company,
        'Otro',
        v_at,
        v_existing.owner_id,
        v_existing.owner_name,
        'Volvió a enviar el formulario (' || v_source.lead_source || ')'
          || coalesce('. ' || nullif(btrim(coalesce(v_row->>'summary', '')), ''), '') || '.',
        true
      );

      insert into public.lead_sheet_imports (organization_id, external_id, source_id, lead_id, outcome, payload)
      values (v_source.organization_id, v_external, v_source.id, v_existing.id, 'linked',
              coalesce(v_row->'payload', '{}'::jsonb));

      v_linked := v_linked + 1;
      continue;
    end if;

    -- Responsable: el que ya tenga en la planilla (por nombre de pila); si no,
    -- turno rotativo saltando perfiles inactivos o de otra organización.
    v_owner := null;
    v_owner_name := null;
    v_hint := lower(split_part(btrim(coalesce(v_row->>'responsable', '')), ' ', 1));
    if v_hint <> '' then
      select p.id, coalesce(nullif(btrim(p.name), ''), p.email)
        into v_owner, v_owner_name
        from public.profiles p
       where p.organization_id = v_source.organization_id
         and p.active is true
         and p.role <> 'visita'
         and lower(split_part(btrim(p.name), ' ', 1)) = v_hint
       order by (p.id = any (v_source.assignees)) desc
       limit 1;
    end if;

    if v_owner is null and v_n > 0 then
      for i in 0 .. v_n - 1 loop
        v_idx := (v_next + i) % v_n;
        select p.id, coalesce(nullif(btrim(p.name), ''), p.email)
          into v_owner, v_owner_name
          from public.profiles p
         where p.id = v_source.assignees[v_idx + 1]
           and p.active is true
           and p.organization_id = v_source.organization_id;
        if v_owner is not null then
          v_next := (v_idx + 1) % v_n;
          exit;
        end if;
      end loop;
    end if;

    v_stage := case
      when v_row->>'stage' in ('Contactado', 'Reunión / Demo', 'Propuesta', 'Negociación', 'Ganado', 'Perdido', 'Remarketing')
        then v_row->>'stage'
      else 'Lead'
    end;
    v_lead_id := gen_random_uuid();

    insert into public.leads (
      id, organization_id, company, industry, source, contact, role, email, phone,
      stage, priority, probability, owner_id, owner_name, notes, stage_history,
      created_at, updated_at
    )
    values (
      v_lead_id,
      v_source.organization_id,
      left(coalesce(v_company, 'Sin empresa'), 200),
      coalesce(v_row->>'industry', ''),
      coalesce(nullif(v_source.lead_source, ''), 'Meta Ads'),
      coalesce(v_row->>'contact', ''),
      coalesce(v_row->>'role', ''),
      coalesce(v_row->>'email', ''),
      coalesce(v_row->>'phone', ''),
      v_stage,
      'Media',
      case v_stage
        when 'Contactado' then 15
        when 'Reunión / Demo' then 35
        when 'Propuesta' then 55
        when 'Negociación' then 75
        when 'Ganado' then 100
        when 'Perdido' then 0
        when 'Remarketing' then 10
        else 5
      end,
      v_owner,
      coalesce(v_owner_name, ''),
      coalesce(v_row->>'notes', ''),
      jsonb_build_array(jsonb_build_object('stage', 'Lead', 'at', v_at))
        || case
             when v_stage <> 'Lead' then jsonb_build_array(jsonb_build_object('stage', v_stage, 'at', now()))
             else '[]'::jsonb
           end,
      v_at,
      now()
    );

    v_technicians := nullif(btrim(coalesce(v_row->>'technicians', '')), '');
    if v_technicians is not null then
      insert into public.discoveries (lead_id, technicians)
      values (v_lead_id, v_technicians)
      on conflict (lead_id) do nothing;
    end if;

    insert into public.lead_sheet_imports (organization_id, external_id, source_id, lead_id, outcome, payload)
    values (v_source.organization_id, v_external, v_source.id, v_lead_id, 'created',
            coalesce(v_row->'payload', '{}'::jsonb));

    v_created := v_created + 1;
  end loop;

  v_summary := jsonb_build_object('created', v_created, 'linked', v_linked, 'known', v_known, 'invalid', v_invalid);

  update public.lead_sheet_sources
     set next_assignee = v_next,
         last_sync_at = now(),
         last_sync_status = 'ok',
         last_sync_error = '',
         last_sync_summary = v_summary,
         last_import_at = case when v_created + v_linked > 0 then now() else last_import_at end
   where id = v_source.id;

  return v_summary;
end;
$$;
