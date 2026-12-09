-- Fase 9.6 · E37: inicio de sesión de la app nativa a través del navegador (PKCE).
-- Códigos de un solo uso, válidos 5 minutos. Solo los usa la Edge Function sesion-nativa con la
-- llave de servicio: nadie más puede leerlos ni escribirlos. Se guarda la huella del código, nunca
-- el código. Se borran con la cuenta.
create table public.native_handoffs (
  code_hash text primary key check (char_length(code_hash) = 43),
  user_id uuid not null references auth.users (id) on delete cascade,
  challenge text not null check (char_length(challenge) = 43),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index native_handoffs_expires on public.native_handoffs (expires_at);
alter table public.native_handoffs enable row level security;
revoke all on public.native_handoffs from anon, authenticated;
