# REQ-020 · Transcripción de reuniones y borradores de actas

TodoTask TT-000048. Decisiones del usuario (2026-12-15): proveedores de transcripción y de IA **conectables** con pantalla de configuración de claves; reglas y plantillas conviven con la IA; alcance completo (reuniones, grabación/carga, transcripción editable, borrador, compromisos→tareas con validación humana, revisión/aprobación/firma, Word/PDF, auditoría).

## Alcance entregado
Ver `CLAUDE.md` (sección REQ-020) y `verify-report.md`. Modelo: `reu_*` (RLS, solo inserción en grabaciones, ediciones, eventos; triggers de inmutabilidad del acta y las firmas).

## Criterios de aceptación → pruebas
| Criterio | Prueba |
|---|---|
| Registrar tipos de reunión por copropiedad | `reuniones.int.spec.ts` › reuniones, roles y aislamiento |
| Grabar y cargar audio/video | › grabaciones (autorización, formato, cifrado, rangos, alteración) |
| Transcripción con interlocutores y marcas de tiempo; editable | › transcripción |
| Borrador de acta (plantilla / IA) sin inventar | › acta; `reuniones.spec.ts` |
| Decisiones, votaciones y compromisos con validación | › sugerencias, decisiones y compromisos |
| Consultar la grabación original | › grabaciones (reproducción y auditoría de consulta) |
| No publicar sin revisión, aprobación y firmas | › acta (revisor ≠ autor, marcas, firmas, publicar) |
| Exportar Word y PDF | › acta |
| Ley 1581 | confirmación de tratamiento para proveedores externos; claves y audio cifrados |
| Historial, aislamiento y registro de usuario/hora | › trazabilidad; RLS |
