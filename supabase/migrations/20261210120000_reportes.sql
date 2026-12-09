-- Fase 10.6 · «Reportar un problema» (Ajustes → Ayuda).
-- Cada reporte se guarda aquí y solo lo lee el responsable de FINCAL desde el panel de Supabase:
-- nadie lo lee con su sesión, ni siquiera quien lo envió. Se crea solo con reportar_problema(),
-- que limita a 5 reportes por hora. Los datos técnicos son opcionales y nunca llevan montos,
-- nombres ni descripciones (los arma la app). Se borran con la cuenta.
create table public.problem_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  texto text not null check (char_length(btrim(texto)) between 5 and 2000),
  lugar text check (lugar is null or char_length(lugar) <= 80),
  tecnico jsonb check (tecnico is null or (jsonb_typeof(tecnico) = 'object' and pg_column_size(tecnico) <= 4096)),
  estado text not null default 'nuevo' check (estado in ('nuevo', 'visto', 'resuelto')),
  creado timestamptz not null default now()
);
create index problem_reports_usuario on public.problem_reports (user_id, creado desc);
alter table public.problem_reports enable row level security;
revoke all on public.problem_reports from anon, authenticated;

create function public.reportar_problema(p_texto text, p_lugar text, p_tecnico jsonb)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  nuevo bigint;
begin
  if uid is null then raise exception 'Se necesita una sesión' using errcode = '42501'; end if;
  if (select count(*) from public.problem_reports where user_id = uid and creado > now() - interval '1 hour') >= 5 then
    raise exception 'Demasiados reportes en una hora' using errcode = 'P0429';
  end if;
  insert into public.problem_reports (user_id, texto, lugar, tecnico)
  values (uid, btrim(p_texto), nullif(btrim(coalesce(p_lugar, '')), ''), p_tecnico)
  returning id into nuevo;
  return nuevo;
end $$;
revoke all on function public.reportar_problema(text, text, jsonb) from public, anon;
grant execute on function public.reportar_problema(text, text, jsonb) to authenticated;
