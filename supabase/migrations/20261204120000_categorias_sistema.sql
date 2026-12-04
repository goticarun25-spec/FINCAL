-- Fase 5 · Categorías del sistema (sección 2, módulo Categorías).
-- Son globales (user_id nulo), de solo lectura y llegan a cada dispositivo con sync_pull.
-- Ids fijos para que sean iguales en todas las bases. icon = nombre del icono en la app.

insert into public.categories (id, user_id, name, direction, income_class, icon, color, is_system) values
  -- Gastos
  ('0fca0000-0000-4000-8000-000000000101', null, 'Alimentación',            'expense', null, 'alimentacion',  '#E0A34A', true),
  ('0fca0000-0000-4000-8000-000000000102', null, 'Restaurantes y delivery', 'expense', null, 'restaurantes',  '#E07A4A', true),
  ('0fca0000-0000-4000-8000-000000000103', null, 'Transporte',              'expense', null, 'transporte',    '#4A90E0', true),
  ('0fca0000-0000-4000-8000-000000000104', null, 'Vivienda',                'expense', null, 'vivienda',      '#8C6BD6', true),
  ('0fca0000-0000-4000-8000-000000000105', null, 'Servicios',               'expense', null, 'servicios',     '#3FB6B2', true),
  ('0fca0000-0000-4000-8000-000000000106', null, 'Salud',                   'expense', null, 'salud',         '#E05B64', true),
  ('0fca0000-0000-4000-8000-000000000107', null, 'Educación',               'expense', null, 'educacion',     '#5B8DEF', true),
  ('0fca0000-0000-4000-8000-000000000108', null, 'Entretenimiento',         'expense', null, 'entretenimiento','#D65BA8', true),
  ('0fca0000-0000-4000-8000-000000000109', null, 'Compras',                 'expense', null, 'compras',       '#C98A3D', true),
  ('0fca0000-0000-4000-8000-00000000010a', null, 'Suscripciones',           'expense', null, 'suscripciones', '#7A7FE0', true),
  ('0fca0000-0000-4000-8000-00000000010b', null, 'Familia y mascotas',      'expense', null, 'familia',       '#5BB37A', true),
  ('0fca0000-0000-4000-8000-00000000010c', null, 'Intereses y comisiones',  'expense', null, 'comisiones',    '#A0A69F', true),
  ('0fca0000-0000-4000-8000-00000000010d', null, 'Otros gastos',            'expense', null, 'otros',         '#8A938E', true),
  -- Ingresos
  ('0fca0000-0000-4000-8000-000000000201', null, 'Sueldo',                  'income', 'ordinary',      'sueldo',     '#36D996', true),
  ('0fca0000-0000-4000-8000-000000000202', null, 'Honorarios y ventas',     'income', 'ordinary',      'honorarios', '#2EB886', true),
  ('0fca0000-0000-4000-8000-000000000203', null, 'Gratificación y bonos',   'income', 'extraordinary', 'bonos',      '#4AC0E0', true),
  ('0fca0000-0000-4000-8000-000000000204', null, 'Reembolsos',              'income', 'ordinary',      'reembolsos', '#7BC96F', true),
  ('0fca0000-0000-4000-8000-000000000205', null, 'Otros ingresos',          'income', 'ordinary',      'otros',      '#8A938E', true)
on conflict (id) do nothing;
