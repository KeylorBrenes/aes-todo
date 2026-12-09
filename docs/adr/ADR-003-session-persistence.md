# ADR-003: La sesión se conserva al cerrar el navegador

- **Estado:** Proposed
- **Fecha:** 2026-12-08
- **Responsable:** Orquestador AES
- **Aprobador:** Responsable del producto (GG_WellCoded), al integrar el PR de la historia US-026

## Contexto
- ADR-002 fijó una cookie de sesión sin `Max-Age` ni `Expires`. El navegador normalmente la borra al cerrarse, aunque el brief dice que la sesión dura hasta cerrarla.
- El responsable del producto decidió que la sesión dure hasta cerrarla, sin plazo propio de la app (D-01 de US-026).

## Decisión
- **Caducidad:** la cookie `aes_session` lleva `Max-Age=34560000` (400 días, el máximo que aceptan los navegadores). Esto reemplaza el «sin `Max-Age` ni `Expires`» de ADR-002; lo demás sigue vigente.
- **Renovación:** `GET /api/session`, que la web llama en cada carga, reenvía la misma cookie si la sesión es válida. El valor no rota.
- **Servidor:** las sesiones guardadas no caducan; solo las borra cerrar sesión.

## Consecuencias
- Las sesiones anteriores se conservan: la primera carga les pone caducidad.
- Un equipo perdido sigue dentro mientras nadie cierre esa sesión. Antes de publicar (REL-003) hay que decidir si hace falta cerrar sesiones de otros navegadores o ponerles un plazo.
