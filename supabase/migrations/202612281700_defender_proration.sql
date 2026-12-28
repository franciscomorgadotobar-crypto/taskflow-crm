-- TaskFlow Defender precision and validations; preserves historical quote calculations.
-- Apply before publishing the corresponding frontend. No table or historic row changes.
BEGIN;
CREATE OR REPLACE FUNCTION internal.quote_compute(p_currency text, p_iva_rate numeric, p_contract_months integer, p_lines jsonb, p_discounts jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  v_prec integer := case when p_currency = 'CLP' then 0 else 2 end;
  v_defender boolean := false;
  v_sw_count integer;
  v_sw_qty numeric;
  v_sw_suffix text;
  v_tag_qty numeric;
  v_registration_qty numeric;
  v_n integer;
  v_nd integer;
  l_ref text[] := '{}';
  l_per text[] := '{}';
  l_qty numeric[] := '{}';
  l_gross numeric[] := '{}';
  l_disc numeric[] := '{}';
  l_dmonths integer[] := '{}';
  d_scope text[] := '{}';
  d_kind text[] := '{}';
  d_val numeric[] := '{}';
  d_months integer[] := '{}';
  d_idx integer[] := '{}';
  v_cur numeric[];
  v_x jsonb;
  v_ref text;
  v_price numeric;
  v_block text;
  v_pass integer;
  v_total numeric;
  v_dt numeric;
  v_share numeric;
  v_sum numeric;
  v_anchor integer;
  v_sub numeric;
  v_net numeric;
  v_iva numeric;
  v_obj jsonb;
  v_setup jsonb;
  v_first jsonb;
  v_proj jsonb := '[]'::jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_contract numeric := 0;
  i integer;
  j integer;
  k integer;
begin
  if p_currency is null or p_currency not in ('UF','CLP','USD') then
    raise exception 'Moneda no válida';
  end if;
  if p_contract_months is null or p_contract_months < 1 or p_contract_months > 120 then
    raise exception 'Los meses de contrato deben estar entre 1 y 120';
  end if;
  if jsonb_typeof(coalesce(p_lines, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_discounts, '[]'::jsonb)) <> 'array' then
    raise exception 'Formato de líneas o descuentos no válido';
  end if;

  -- Only the new versioned Defender catalog gets higher precision.
  select exists(select 1 from jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) x
                 where left(x->>'code', 6) = 'DEF26_') into v_defender;
  if v_defender then
    if p_currency <> 'UF' or p_contract_months not in (12,24,36) then
      raise exception 'Defender diciembre 2026 exige UF y plazo de 12, 24 o 36 meses';
    end if;
    if exists (select 1 from jsonb_array_elements(p_lines) x
           where left(coalesce(x->>'code',''), 9) <> ('DEF26_' || p_contract_months || '_')
              or x->>'periodicity' is distinct from 'mensual'
              or (x->>'quantity')::numeric <> trunc((x->>'quantity')::numeric)) then
      raise exception 'Las líneas Defender deben pertenecer al mismo plazo, ser mensuales y tener cantidades enteras';
    end if;
    if exists (select 1 from jsonb_array_elements(p_lines) x group by x->>'code' having count(*) > 1) then
      raise exception 'No dupliques conceptos del catálogo Defender';
    end if;
    select count(*), max((x->>'quantity')::numeric), max(x->>'code')
      into v_sw_count, v_sw_qty, v_sw_suffix
      from jsonb_array_elements(p_lines) x where left(x->>'code', 12) = ('DEF26_' || p_contract_months || '_SW_');
    if v_sw_count <> 1 or v_sw_qty is null or v_sw_qty <= 0
       or v_sw_suffix <> ('DEF26_' || p_contract_months || '_' ||
         case when v_sw_qty <= 100 then 'SW_001_100' when v_sw_qty <= 500 then 'SW_101_500' else 'SW_501_PLUS' end) then
      raise exception 'Selecciona una sola tarifa Defender, correspondiente al total de usuarios activos';
    end if;
    select coalesce(sum((x->>'quantity')::numeric),0) into v_tag_qty
      from jsonb_array_elements(p_lines) x where left(x->>'code', 13) = ('DEF26_' || p_contract_months || '_TAG_');
    select coalesce(sum((x->>'quantity')::numeric),0) into v_registration_qty
      from jsonb_array_elements(p_lines) x where x->>'code' = 'DEF26_' || p_contract_months || '_SETUP_TAGGED';
    if v_tag_qty <> v_registration_qty then
      raise exception 'La cantidad de registros de implementación debe coincidir con el total de etiquetas RFID';
    end if;
    v_prec := 12;
  end if;

  v_n := jsonb_array_length(coalesce(p_lines, '[]'::jsonb));
  v_nd := jsonb_array_length(coalesce(p_discounts, '[]'::jsonb));

  for i in 1..v_n loop
    v_x := p_lines -> (i - 1);
    v_ref := nullif(btrim(coalesce(v_x->>'ref', '')), '');
    if v_ref is null then
      raise exception 'Cada línea necesita una referencia';
    end if;
    if v_ref = any(l_ref) then
      raise exception 'Referencia de línea duplicada: %', v_ref;
    end if;
    l_ref[i] := v_ref;
    l_per[i] := v_x->>'periodicity';
    if l_per[i] is null or l_per[i] not in ('unico','mensual') then
      raise exception 'Periodicidad no válida en la línea %', i;
    end if;
    l_qty[i] := nullif(v_x->>'quantity', '')::numeric;
    if l_qty[i] is null or l_qty[i] <= 0 then
      raise exception 'La cantidad de la línea % debe ser mayor que cero', i;
    end if;
    v_price := nullif(v_x->>'unit_price', '')::numeric;
    if v_price is null or v_price < 0 then
      raise exception 'Precio no válido en la línea %', i;
    end if;
    l_gross[i] := round(l_qty[i] * v_price, v_prec);
    l_disc[i] := 0;
    l_dmonths[i] := 0;
  end loop;

  for j in 1..v_nd loop
    v_x := p_discounts -> (j - 1);
    d_scope[j] := v_x->>'scope';
    d_kind[j] := v_x->>'kind';
    d_val[j] := coalesce(nullif(v_x->>'value', '')::numeric, 0);
    d_months[j] := nullif(v_x->>'months', '')::integer;
    d_idx[j] := null;

    if d_scope[j] is null or d_scope[j] not in ('line','setup_total','monthly_total') then
      raise exception 'Alcance no válido en el descuento %', j;
    end if;
    if d_kind[j] is null or d_kind[j] not in ('percent','amount','fixed_price','free') then
      raise exception 'Tipo no válido en el descuento %', j;
    end if;
    if d_kind[j] = 'free' then
      d_val[j] := 0;
    end if;
    if d_val[j] < 0 then
      raise exception 'El valor del descuento % no puede ser negativo', j;
    end if;
    if d_kind[j] = 'percent' and d_val[j] > 100 then
      raise exception 'El porcentaje del descuento % no puede superar 100', j;
    end if;
    if d_months[j] is not null and (d_months[j] < 1 or d_months[j] > p_contract_months) then
      raise exception 'Los meses del descuento % deben estar entre 1 y %', j, p_contract_months;
    end if;
    if d_scope[j] = 'line' then
      d_idx[j] := array_position(l_ref, v_x->>'item_ref');
      if d_idx[j] is null then
        raise exception 'El descuento % apunta a una línea inexistente', j;
      end if;
      if l_per[d_idx[j]] = 'unico' and d_months[j] is not null then
        raise exception 'Los descuentos de habilitación no usan meses (descuento %)', j;
      end if;
    elsif d_scope[j] = 'setup_total' and d_months[j] is not null then
      raise exception 'Los descuentos de habilitación no usan meses (descuento %)', j;
    end if;
  end loop;

  for v_pass in 0..p_contract_months loop
    v_block := case when v_pass = 0 then 'unico' else 'mensual' end;
    v_cur := l_gross;

    for j in 1..v_nd loop
      continue when v_pass > 0 and d_months[j] is not null and v_pass > d_months[j];

      if d_scope[j] = 'line' then
        k := d_idx[j];
        continue when l_per[k] <> v_block;
        v_dt := case d_kind[j]
          when 'percent' then round(v_cur[k] * d_val[j] / 100, v_prec)
          when 'amount' then round(d_val[j], v_prec)
          when 'fixed_price' then v_cur[k] - round(d_val[j] * l_qty[k], v_prec)
          else v_cur[k]
        end;
        v_cur[k] := v_cur[k] - least(greatest(v_dt, 0), v_cur[k]);

      elsif (d_scope[j] = 'setup_total' and v_block = 'unico')
         or (d_scope[j] = 'monthly_total' and v_block = 'mensual') then
        v_total := 0;
        v_anchor := null;
        for i in 1..v_n loop
          if l_per[i] = v_block then
            v_total := v_total + v_cur[i];
            if v_anchor is null or v_cur[i] > v_cur[v_anchor] then
              v_anchor := i;
            end if;
          end if;
        end loop;
        continue when v_total <= 0;

        v_dt := case d_kind[j]
          when 'percent' then round(v_total * d_val[j] / 100, v_prec)
          when 'amount' then round(d_val[j], v_prec)
          when 'fixed_price' then v_total - round(d_val[j], v_prec)
          else v_total
        end;
        v_dt := least(greatest(v_dt, 0), v_total);
        continue when v_dt = 0;

        -- Reparto proporcional; la línea mayor absorbe la diferencia de redondeo.
        v_sum := 0;
        for i in 1..v_n loop
          if l_per[i] = v_block and i <> v_anchor then
            v_share := least(round(v_dt * v_cur[i] / v_total, v_prec), v_cur[i]);
            v_cur[i] := v_cur[i] - v_share;
            v_sum := v_sum + v_share;
          end if;
        end loop;
        v_cur[v_anchor] := v_cur[v_anchor] - least(greatest(v_dt - v_sum, 0), v_cur[v_anchor]);
      end if;
    end loop;

    v_sub := 0;
    v_net := 0;
    for i in 1..v_n loop
      if l_per[i] = v_block then
        v_sub := v_sub + l_gross[i];
        v_net := v_net + v_cur[i];
        if v_pass <= 1 then
          l_disc[i] := l_gross[i] - v_cur[i];
        end if;
        if v_pass >= 1 and v_cur[i] < l_gross[i] then
          l_dmonths[i] := l_dmonths[i] + 1;
        end if;
      end if;
    end loop;

    v_iva := round(v_net * p_iva_rate, v_prec);
    v_obj := jsonb_build_object(
      'subtotal', v_sub, 'discount', v_sub - v_net, 'net', v_net,
      'iva', v_iva, 'total', v_net + v_iva
    );
    v_contract := v_contract + v_net;

    if v_pass = 0 then
      v_setup := v_obj;
    else
      if v_pass = 1 then
        v_first := v_obj;
      end if;
      v_proj := v_proj || jsonb_build_array(v_obj || jsonb_build_object('month', v_pass));
    end if;
  end loop;

  for i in 1..v_n loop
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'ref', l_ref[i],
      'periodicity', l_per[i],
      'subtotal', l_gross[i],
      'discount', l_disc[i],
      'total', l_gross[i] - l_disc[i],
      'discount_months', l_dmonths[i]
    ));
  end loop;

  -- Contract totals are centesimal UF; monthly amounts retain precise proration.
  if v_defender then v_contract := round(v_contract, 2); end if;
  v_iva := round(v_contract * p_iva_rate, case when v_defender then 2 else v_prec end);
  return jsonb_build_object(
    'currency', p_currency,
    'iva_rate', p_iva_rate,
    'contract_months', p_contract_months,
    'lines', v_lines,
    'setup', v_setup,
    'monthly', v_first,
    'projection', v_proj,
    'contract', jsonb_build_object('net', v_contract, 'iva', v_iva, 'total', v_contract + v_iva)
  );
end;
$function$;

COMMIT;
