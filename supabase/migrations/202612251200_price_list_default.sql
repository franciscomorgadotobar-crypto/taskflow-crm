-- "Vigente" no distingue cuál lista usar cuando hay varias activas: la
-- Propuesta comercial (renderCommercialQuoteV2 / commercialV2Draft) tomaba
-- la más reciente por fecha de creación, que terminó siendo "TaskFlow
-- Defender · referencia Las Condes · 12 meses" (lista municipal) en vez de
-- la lista general. Se agrega una marca explícita de lista predefinida, una
-- por organización, y se usa para la lista general, renombrada a
-- "Lista de precios TaskFlow".

alter table public.price_lists add column is_default boolean not null default false;

create unique index price_lists_one_default_per_org
  on public.price_lists (organization_id)
  where is_default;

update public.price_lists set name = 'Lista de precios TaskFlow'
  where id = '5f148c75-fe4d-4f1a-9a35-d62bd62975c6';

update public.price_lists set is_default = true
  where id = '5f148c75-fe4d-4f1a-9a35-d62bd62975c6';
