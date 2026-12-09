-- Avisos push (fase 9.4): cada persona ve y cambia solo sus dispositivos; se borran con la cuenta.

reset role;
insert into auth.users (id, email) values
  ('a5111111-0000-4000-8000-000000000001', 'push1@fincal.test'),
  ('a5222222-0000-4000-8000-000000000002', 'push2@fincal.test');
insert into public.profiles (id, user_id) values
  ('a5111111-0000-4000-8000-000000000001', 'a5111111-0000-4000-8000-000000000001'),
  ('a5222222-0000-4000-8000-000000000002', 'a5222222-0000-4000-8000-000000000002')
on conflict do nothing;

select tests.act_as('a5111111-0000-4000-8000-000000000001');
select public.registrar_push('https://fcm.googleapis.com/fcm/send/uno', repeat('B', 87), repeat('a', 22), true, true, true, false, 7::smallint, 'America/Lima');
select tests.eq((select user_id::text from public.push_subscriptions), 'a5111111-0000-4000-8000-000000000001', 'Push: la fila queda a nombre de quien activa los avisos');
select tests.eq((select hora from public.push_subscriptions), 7::smallint, 'Push: guarda la hora elegida');
select tests.throws($$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://x.test/a', repeat('B', 87), repeat('a', 22))$$, '42501', 'Push: no se inserta directo, solo con registrar_push');
select tests.throws($$select public.registrar_push('http://inseguro.test/a', repeat('B', 87), repeat('a', 22), true, true, true, false, 8::smallint, 'America/Lima')$$, '23514', 'Push: solo direcciones https');
select tests.throws($$update public.push_subscriptions set hora = 24$$, '23514', 'Push: hora entre 0 y 23');
select tests.throws($$update public.push_subscriptions set ultimo_envio = current_date$$, '42501', 'Push: la fecha del último envío solo la escribe el servidor');
update public.push_subscriptions set aviso_hoy = true, hora = 9;
select tests.eq((select hora from public.push_subscriptions), 9::smallint, 'Push: la persona cambia sus preferencias');
reset role;

select tests.act_as('a5222222-0000-4000-8000-000000000002');
select tests.eq((select count(*) from public.push_subscriptions), 0::bigint, 'Push: otra persona no ve los dispositivos ajenos');
update public.push_subscriptions set hora = 3;
delete from public.push_subscriptions;
reset role;
select tests.eq((select hora from public.push_subscriptions where endpoint like '%/uno'), 9::smallint, 'Push: otra persona no puede cambiar ni borrar dispositivos ajenos');

-- Mismo navegador, otra persona inicia sesión y activa los avisos: la fila pasa a ser suya.
select tests.act_as('a5222222-0000-4000-8000-000000000002');
select public.registrar_push('https://fcm.googleapis.com/fcm/send/uno', repeat('C', 87), repeat('b', 22), true, false, true, false, 8::smallint, 'America/Lima');
reset role;
select tests.eq((select user_id::text from public.push_subscriptions where endpoint like '%/uno'), 'a5222222-0000-4000-8000-000000000002', 'Push: un navegador recibe los avisos solo de quien los activó al último');
select tests.eq((select count(*) from public.push_subscriptions), 1::bigint, 'Push: sin filas duplicadas por navegador');

select tests.act_as_anon();
select tests.throws($$select * from public.push_subscriptions$$, '42501', 'Push: sin sesión no se ve nada');
select tests.throws($$select public.registrar_push('https://x.test/c', repeat('B', 87), repeat('a', 22), true, true, true, false, 8::smallint, 'America/Lima')$$, '42501', 'Push: sin sesión no se registra nada');
reset role;

delete from auth.users where id = 'a5222222-0000-4000-8000-000000000002';
select tests.eq((select count(*) from public.push_subscriptions), 0::bigint, 'Push: se borran con la cuenta');

-- Inicio de sesión de la app nativa (E37): la tabla de códigos no es accesible desde la app.
select tests.act_as('a5111111-0000-4000-8000-000000000001');
select tests.throws($$select * from public.native_handoffs$$, '42501', 'Sesión nativa: nadie lee los códigos con su sesión');
select tests.throws($$insert into public.native_handoffs (code_hash, user_id, challenge, expires_at) values (repeat('a', 43), auth.uid(), repeat('b', 43), now())$$, '42501', 'Sesión nativa: nadie crea códigos con su sesión');
reset role;
