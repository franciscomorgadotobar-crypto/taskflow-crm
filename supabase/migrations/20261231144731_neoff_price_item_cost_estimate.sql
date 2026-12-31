-- Costo interno referencial reutilizable, separado de los valores de venta.
alter table public.price_list_items add column if not exists cost_estimate_clp numeric check (cost_estimate_clp is null or cost_estimate_clp >= 0);
comment on column public.price_list_items.cost_estimate_clp is 'Costo interno referencial en pesos chilenos; no es precio de venta ni se exporta en cotizaciones al cliente.';
