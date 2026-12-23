-- Detección de llamadas hechas desde el teléfono.
--
-- call_tokens: llave por usuario para que su teléfono avise al CRM. Solo se guarda
--   la huella SHA-256; la llave se muestra una vez al generarla en "Mi cuenta".
-- pending_calls: llamadas a prospectos que esperan respuesta ("¿Hablaste con…?").
--   Solo las crea la Edge Function call-log (service_role).

begin;

create table public.call_tokens (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.call_tokens enable row level security;

create policy call_tokens_own_select on public.call_tokens
for select to authenticated using (user_id = auth.uid());

create policy call_tokens_own_insert on public.call_tokens
for insert to authenticated with check (user_id = auth.uid());

create policy call_tokens_own_update on public.call_tokens
for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.pending_calls (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  contact_key text not null default '',
  called_at timestamptz not null default now(),
  status text not null default 'pendiente' check (status in ('pendiente', 'registrada', 'descartada')),
  resolved_at timestamptz
);

create index pending_calls_user_pending_idx
  on public.pending_calls(user_id, called_at desc) where status = 'pendiente';
create index pending_calls_lead_idx on public.pending_calls(lead_id);
create index pending_calls_org_idx on public.pending_calls(organization_id);

alter table public.pending_calls enable row level security;

create policy pending_calls_own_select on public.pending_calls
for select to authenticated using (user_id = auth.uid() and internal.can_see_lead(lead_id));

create policy pending_calls_own_update on public.pending_calls
for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

commit;
