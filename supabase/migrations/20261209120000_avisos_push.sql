-- Fase 9.4 · Avisos push de la PWA (E31).
--
-- Una fila por dispositivo que activó los avisos: la dirección del servidor de push del navegador,
-- sus llaves públicas y lo que esa persona quiere recibir en ese dispositivo (tipos y hora local).
-- No es una tabla sincronizada: cada dispositivo administra la suya. Se borra con la cuenta.
-- Solo la función diaria (con la llave de servicio) lee todas las filas para enviar.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 80 and 100),
  auth text not null check (char_length(auth) between 16 and 30),
  aviso_saldo boolean not null default true,
  aviso_atrasos boolean not null default true,
  aviso_tarjetas boolean not null default true,
  aviso_hoy boolean not null default false,
  hora smallint not null default 8 check (hora between 0 and 23),
  zona_horaria text not null default 'America/Lima' check (char_length(zona_horaria) <= 60),
  ultimo_envio date,
  creada timestamptz not null default now(),
  actualizada timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy push_select on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy push_update on public.push_subscriptions for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_delete on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));

-- Permisos mínimos: ver, borrar y cambiar sus preferencias. Se crea solo con registrar_push(), y
-- ultimo_envio lo escribe solo el servidor.
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant update (aviso_saldo, aviso_atrasos, aviso_tarjetas, aviso_hoy, hora, zona_horaria, actualizada) on public.push_subscriptions to authenticated;

-- Activa los avisos en este dispositivo. Si el navegador ya estaba registrado (por ejemplo, otra
-- persona usó antes este dispositivo), esa fila se reemplaza: la dirección es de este navegador.
create function public.registrar_push(
  p_endpoint text, p_p256dh text, p_auth text,
  p_saldo boolean, p_atrasos boolean, p_tarjetas boolean, p_hoy boolean,
  p_hora smallint, p_zona text
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  nuevo uuid;
begin
  if uid is null then raise exception 'Se necesita una sesión' using errcode = '42501'; end if;
  perform public.assert_account_active();
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, aviso_saldo, aviso_atrasos, aviso_tarjetas, aviso_hoy, hora, zona_horaria)
  values (uid, p_endpoint, p_p256dh, p_auth, p_saldo, p_atrasos, p_tarjetas, p_hoy, p_hora, p_zona)
  returning id into nuevo;
  return nuevo;
end $$;
revoke all on function public.registrar_push(text, text, text, boolean, boolean, boolean, boolean, smallint, text) from public, anon;
grant execute on function public.registrar_push(text, text, text, boolean, boolean, boolean, boolean, smallint, text) to authenticated;
