-- Run as a read-only verification after applying the migration.
DO $test$
DECLARE
  result jsonb;
  lines jsonb;
  cases record;
BEGIN
  FOR cases IN SELECT * FROM (VALUES (52, 312, 156, 104, 52, 0, 1485.16::numeric),
                                    (50, 250, 150, 50, 50, 16, 1465.50::numeric))
                    v(users, tags, mini, standard, textile, hours, expected)
  LOOP
    SELECT jsonb_agg(jsonb_build_object('ref',code,'code', 'DEF26_12_' || code,
              'periodicity','mensual','quantity',qty,'unit_price',
              CASE WHEN code LIKE 'SW_%' THEN price ELSE round(price/12,12) END))
      INTO lines
      FROM (VALUES ('HW_TUNNEL',1,150::numeric), ('HW_CONTROL',1,50), ('HW_INDOOR',2,8),
        ('HW_OUTDOOR',2,10), ('HW_ALARM',2,4), ('HW_BIOMETRIC',1,5),
        ('HW_PORTABLE',1,5), ('HW_UPS',1,6), ('HW_ROUTER',1,2),
        ('TAG_MINI',cases.mini,.15), ('TAG_STD',cases.standard,.14),
        ('TAG_TEXT',cases.textile,.10), ('SETUP_SITE',1,400),
        ('SETUP_TAGGED',cases.tags,.10), ('SETUP_ONPREM',cases.hours,1.50),
        ('SW_001_100',cases.users,1.20)) v(code,qty,price)
      WHERE qty>0;
    result := internal.quote_compute('UF',.19,12,lines,'[]');
    IF (result->'contract'->>'net')::numeric <> cases.expected
       OR abs((result->'monthly'->>'net')::numeric-cases.expected/12)>0.0000001
       OR (result->'setup'->>'net')::numeric <>0 THEN
      RAISE EXCEPTION 'Defender reconciliation failed: %',result;
    END IF;
  END LOOP;
  -- Legacy calculation still rounds the line to two decimals.
  result := internal.quote_compute('UF',.19,12,'[{"ref":"x","code":"GE_BASE","periodicity":"mensual","quantity":1,"unit_price":0.333333}]','[]');
  IF (result->'monthly'->>'net')::numeric <> .33 THEN RAISE EXCEPTION 'Legacy precision changed'; END IF;
END;
$test$;
