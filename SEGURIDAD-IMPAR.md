# IMPAR · Seguridad de acceso · Protocolo 002

- **Ingreso:** 5 contraseñas incorrectas desde una conexión la pausan 15 minutos para esa cuenta. Con 10 fallos entre
  todas las conexiones se pausan las desconocidas; quien ya entró desde la suya en los últimos 30 días sigue pudiendo.
- **Contraseñas nuevas:** 10 caracteres o más. Las anteriores siguen entrando y el CRM solo sugiere cambiarlas: por decisión
  de administración no hay cambio obligatorio ni segundo paso. Un usuario creado sin contraseña recibe una al azar, que se
  muestra una sola vez.
- **Sesiones:** el canal en vivo usa un pase propio que no sirve para otra función.
- **Permisos:** en la búsqueda general, un agente ve de los clientes ajenos nombre, teléfono, ciudad, sucursal y responsable.
  Las solicitudes de contacto las responde el responsable o administración. Los grupos internos, sus miembros.
- **Adjuntos:** las direcciones van firmadas y vencen entre 1 y 2 días después; al abrir la conversación se renuevan solas.
- **Puerto interno:** solo atiende al servidor web del mismo VPS. Para una prueba puntual: `ACCESO_DIRECTO=si` en `.env`.
- **Auditoría:** guarda el usuario de ingreso además del nombre visible.

Migración `050_auditoria_usuario_impar.sql`: aditiva, no cierra sesiones ni borra datos.
Pruebas: `node scripts/test-seguridad-impar.mjs` y `node scripts/test-seguridad-pg.mjs`.

Reversión: volver al commit anterior. Las columnas nuevas pueden quedar.
