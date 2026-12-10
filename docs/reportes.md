# Leer los reportes de «Reportar un problema» (fase 10.6)

Los reportes que envían las personas desde **Ajustes → Ayuda → Reportar un problema** se guardan en
la tabla `problem_reports` de Supabase. Nadie los puede leer con su sesión de la app, ni siquiera
quien los envió: solo tú, desde el panel de Supabase.

## Ver los reportes nuevos

1. Entra a <https://supabase.com/dashboard> y abre el proyecto de FINCAL.
2. En el menú de la izquierda, entra a **SQL Editor** y pulsa **New query**.
3. Pega esto y pulsa **Run**:

```sql
select r.id, r.creado at time zone 'America/Lima' as fecha, u.email, r.lugar, r.texto, r.tecnico
from public.problem_reports r join auth.users u on u.id = r.user_id
where r.estado = 'nuevo'
order by r.id desc;
```

También se ven en **Table Editor → problem_reports**, sin el correo.

## Marcar un reporte

```sql
update public.problem_reports set estado = 'visto' where id = 12;     -- o 'resuelto'
```

## Qué trae cada reporte

| Columna | Qué es |
| --- | --- |
| `texto` | Lo que escribió la persona (de 5 a 2000 caracteres). |
| `lugar` | La sección que eligió, o vacío. |
| `tecnico` | Solo si dejó marcada la casilla: versión de la app (commit), plataforma (web, android, ios), navegador, tamaño de pantalla, ruta, tema y hasta 5 errores recientes. Nunca montos, nombres ni descripciones: los mensajes de error se guardan sin cifras de 4 o más dígitos. |

Cada persona puede enviar hasta 5 reportes por hora. Los reportes se borran con su cuenta.

Para responder, escribe desde el correo de FINCAL a la dirección de la consulta. Si el reporte
describe un posible problema de seguridad o de datos, sigue el procedimiento de incidentes del
documento legal de referencia (sección «Qué hacer si hay un incidente»).
