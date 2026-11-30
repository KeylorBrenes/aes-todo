# ADR-002: Convención de sesión

- **Estado:** Proposed
- **Fecha:** 2026-11-29
- **Responsable:** Orquestador AES
- **Aprobador:** Responsable del producto (GG_WellCoded), al integrar el cierre de US-002

## Contexto
- US-001 creó la sesión al crear la cuenta, y US-002 la reutiliza tal cual para iniciar sesión. Las próximas historias de tareas (US-004 en adelante) exigen la sesión, y US-003 la cierra.
- La retrospectiva de US-001 dejó esta convención para proponerla como ADR cuando otra historia la reutilizara.

## Decisión
- **Cookie:** `aes_session`, con un valor aleatorio de 32 bytes en base64url, `HttpOnly; SameSite=Strict; Path=/`, sin `Max-Age` ni `Expires`. `Secure` se agrega cuando haya HTTPS (EN-003).
- **Almacenamiento:** en la base solo se guarda el SHA-256 del valor (tabla `session`), nunca el valor de la cookie.
- **Una sesión por navegador:** iniciar sesión crea una sesión nueva y no cierra las demás (D-03 de US-002). La sesión dura hasta cerrarla (US-003); no caduca sola.
- **Lectura:** `GET /api/session` devuelve `{"accountExists", "username"}` y nunca responde 401: la pantalla decide con esos dos campos. Cada ruta que exija sesión la comprueba en el servidor con el mismo lector de la cookie (`src/server/src/http/session_cookie.rs`).
- **Entrada:** la contraseña se verifica con Argon2id en `spawn_blocking`. Tras 5 fallos seguidos hay un bloqueo global, definido en el catálogo de diseño.

## Consecuencias
- Las historias de tareas reutilizan esta sesión sin inventar otra; un cambio (caducidad, cierre en todos los navegadores, límite por dirección) es un ADR nuevo.
- Antes de publicar (EN-003) hay que agregar `Secure` y un límite por dirección.
