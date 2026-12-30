-- Defender también se puede cotizar en pesos (CLP), con la UF de la cotización.
-- Solo cambia cómo se calcula una cotización Defender en pesos; las de UF dan lo mismo y no se toca ningún dato guardado.
do $patch$
declare
  v_def text;
  v_step text[];
  v_build text[][] := array[
    ['if v_currency is distinct from ''UF'' then raise exception ''Defender se cotiza en UF''; end if;',
     'if v_currency is null or v_currency not in (''UF'',''CLP'') then raise exception ''Defender se cotiza en UF o en pesos''; end if;'],
    ['when v_item.id is null then case when v_sw then v_unit else v_unit * 12 end',
     'when v_item.id is null and v_currency = ''CLP'' and v_list.currency = ''UF'' then
            round(round((v_line->>''list_price'')::numeric * case when v_sw then 1 else 12 end, 6) * v_uf, 0)
          when v_item.id is null then case when v_sw then v_unit else v_unit * 12 end'],
    ['''list_price'', v_base, ''list_currency'', ''UF'',', '''list_price'', v_base, ''list_currency'', v_currency,']];
  v_compute text[][] := array[
    ['elsif p_currency = ''UF'' and exists (', 'elsif p_currency in (''UF'',''CLP'') and exists ('],
    ['if v_defender then v_contract := round(v_contract, 2); end if;',
     'if v_defender then v_contract := round(v_contract, case when p_currency = ''CLP'' then 0 else 2 end); end if;'],
    ['case when v_defender then 2 else v_prec end', 'case when v_defender and p_currency <> ''CLP'' then 2 when v_defender then 0 else v_prec end']];
begin
  v_def := pg_get_functiondef('internal.quote_build(jsonb,jsonb,jsonb,uuid)'::regprocedure);
  foreach v_step slice 1 in array v_build loop
    if (length(v_def) - length(replace(v_def, v_step[1], ''))) <> length(v_step[1]) then raise exception 'quote_build cambió: %', v_step[1]; end if;
    v_def := replace(v_def, v_step[1], v_step[2]);
  end loop;
  execute v_def;
  v_def := pg_get_functiondef('internal.quote_compute(text,numeric,integer,jsonb,jsonb)'::regprocedure);
  foreach v_step slice 1 in array v_compute loop
    if (length(v_def) - length(replace(v_def, v_step[1], ''))) <> length(v_step[1]) then raise exception 'quote_compute cambió: %', v_step[1]; end if;
    v_def := replace(v_def, v_step[1], v_step[2]);
  end loop;
  execute v_def;
end $patch$;
