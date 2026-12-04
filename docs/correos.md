# Correos de FINCAL en español

En Supabase › Authentication › Emails › Templates, cada plantilla lleva este asunto y el HTML del archivo indicado:

| Plantilla en Supabase | Asunto | Archivo |
| --- | --- | --- |
| Confirm signup | Confirma tu correo en FINCAL | `supabase/templates/confirmacion.html` |
| Reset password | Elige una contraseña nueva para FINCAL | `supabase/templates/recuperar.html` |
| Change email address | Confirma tu nuevo correo en FINCAL | `supabase/templates/cambio-correo.html` |
| Invite user | Te invitaron a FINCAL | `supabase/templates/invitacion.html` |

Todas usan `{{ .ConfirmationURL }}`, que funciona con el flujo PKCE de la app.
