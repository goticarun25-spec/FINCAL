-- Reportar un problema (fase 10.6): se crea solo con reportar_problema(); nadie lo lee con su sesión.

reset role;
insert into auth.users (id, email) values
  ('a7111111-0000-4000-8000-000000000001', 'reporte1@fincal.test'),
  ('a7222222-0000-4000-8000-000000000002', 'reporte2@fincal.test');

select tests.act_as('a7111111-0000-4000-8000-000000000001');
select tests.ok((select public.reportar_problema('El disponible no cambió al guardar', 'Inicio', '{"version":"abc","pantalla":"/"}'::jsonb)) > 0, 'Reportes: la persona envía un reporte y recibe su número');
select tests.throws($$select * from public.problem_reports$$, '42501', 'Reportes: nadie lee los reportes con su sesión');
select tests.throws($$insert into public.problem_reports (user_id, texto) values (auth.uid(), 'directo')$$, '42501', 'Reportes: no se insertan directo, solo con reportar_problema');
select tests.throws($$select public.reportar_problema('   ', null, null)$$, '23514', 'Reportes: el texto no puede estar vacío');
select tests.throws($$select public.reportar_problema('Texto válido', null, '[1,2]'::jsonb)$$, '23514', 'Reportes: los datos técnicos son un objeto');
select tests.throws($$select public.reportar_problema('Texto válido', null, jsonb_build_object('x', repeat('a', 5000)))$$, '23514', 'Reportes: los datos técnicos tienen un tamaño máximo');
select public.reportar_problema('Segundo reporte', '', null);
select public.reportar_problema('Tercer reporte', null, null);
select public.reportar_problema('Cuarto reporte', null, null);
select public.reportar_problema('Quinto reporte', null, null);
select tests.throws($$select public.reportar_problema('Sexto reporte', null, null)$$, 'P0429', 'Reportes: máximo 5 por hora');
reset role;

select tests.eq((select user_id::text from public.problem_reports order by id limit 1), 'a7111111-0000-4000-8000-000000000001', 'Reportes: queda a nombre de quien lo envía');
select tests.eq((select count(*) from public.problem_reports where lugar is null), 4::bigint, 'Reportes: el lugar vacío se guarda como nulo');

select tests.act_as_anon();
select tests.throws($$select public.reportar_problema('Sin sesión', null, null)$$, '42501', 'Reportes: sin sesión no se envía nada');
reset role;

delete from auth.users where id = 'a7111111-0000-4000-8000-000000000001';
select tests.eq((select count(*) from public.problem_reports), 0::bigint, 'Reportes: se borran con la cuenta');
