# Diseño · REQ-015 Informes

## Modelo (RLS)
- `informe_programacion` — plantilla con tipo, secciones, frecuencia (`SEMANAL`…`ANUAL`), `proxima`, destinatarios y bandera `activa`.
- `informe` — cabecera `INF-0001` (candado `pg_advisory_xact_lock` por copropiedad), tipo, período, vínculo opcional a programación; único `(programacion_id, periodo_inicio)` para idempotencia.
- `informe_version` — número secuencial por informe, estado, corte, secciones, filtros JSON, **contenido JSON** (instantánea), observaciones, destinatarios, autor/aprobador/publicador.
- `informe_revision` — solo inserción (`ENVIADO` | `DEVUELTO` | `APROBADO`).
- `informe_exportacion` — solo inserción (formato `pdf` | `xlsx`, actor, fecha).
- `informe_evento` — historial append-only por informe (acciones `GENERADO`, `EDITADO`, `ENVIADO_REVISION`, etc.).

**Inmutabilidad (RN-04):** trigger `informe_version_inmutable` antes de `UPDATE`: versiones `PUBLICADO` o `ARCHIVADO` no alteran contenido, secciones, filtros, corte, observaciones ni destinatarios; `ARCHIVADO` no cambia de estado; `PUBLICADO` solo pasa a `ARCHIVADO`.

**Grants:** `zulu_app` sin `DELETE` en tablas de historial; `informe_revision`, `informe_exportacion` e `informe_evento` solo `SELECT` + `INSERT`.

## Reglas puras
`packages/shared/src/informes.ts`:
- `validarPeriodo` (RN-01): inicio ≤ fin; corte ≥ fin; fechas ISO válidas → «Período inválido».
- `ejecucionPorcentaje`, `cumplimientoPorcentaje` (RN-03): denominador ≤ 0 → `null`.
- `variacion`, `periodoEquivalente` (RN-05): sin inventar variación.
- `evaluarTransicionInforme` (RN-04): no publicar sin `APROBADO`; «Aprobación requerida».

Tras cambiar reglas: `pnpm --filter @zulu/shared build`.

## Fuentes de datos
`apps/api/src/informes/informes.fuentes.ts` — colectores por sección; cada uno devuelve indicadores, detalle tabular opcional y metadatos de fuente:

| Tipo | Secciones |
|------|-----------|
| ADMINISTRATIVO | pqrs, contratos, juridico, tareas, documentos |
| FINANCIERO | ingresos, cartera, gastos, presupuesto |
| OPERATIVO | mantenimiento, tareas |

`consultarSeccion` marca `SIN_DATOS` si la consulta está vacía, `NO_DISPONIBLE` si falla (mensaje «Fuente no disponible»). Jurídico: solo agregados (minimización de datos personales).

**Construcción del contenido** (`InformesService.construir`): consulta período actual y equivalente; arma `comparativo.indicadores` con `variacion`; `incompleto = fuentes.some(estado !== 'DISPONIBLE')`. Los módulos de origen no se modifican.

## API
`apps/api/src/informes/` bajo `/api/v1/informes`:
- `GET catalogo` — tipos y mapeo área.
- `POST previa` — vista previa sin guardar.
- `GET` / `POST` — listar y generar.
- Ciclo de versión: `editar`, `revision`, `devolver`, `aprobar`, `publicar`, `archivar`, `nueva-version`.
- `GET …/exportar?formato=pdf|xlsx` — PDF vía `reporteAPdf` (cartera), Excel con hojas Indicadores, Fuentes y detalle por sección.
- Programación: `GET/POST programaciones`, `POST programaciones/ejecutar` (`@RequierePermiso('09', 'aprobar')`).

Mutaciones de versión con `SELECT … FOR UPDATE` de la fila (`cargarVersion`). Consecutivo con advisory lock por copropiedad.

**Auditoría:** `informe.*` en `AuditoriaService`; consulta de informe financiero registra `informe.consultado`; exportación registra `informe.exportado`.

## Permisos (servicio)
```typescript
ADMINISTRATIVO → '01' | FINANCIERO → '02' | OPERATIVO → '05'
```
`exigirRevisor`: `aprobar` en el área + `!esAutor`. Destinatarios publicados: lectura sin área, sin exportar.

## Web (pendiente otro agente)
Rutas propuestas: `/informes` (tablero, catálogo, constructor, bandeja de revisión, programación, versiones) y detalle por informe; menú según permisos por tipo.

## Pruebas
- Unitarias: `packages/shared/src/informes.spec.ts` (período, indicadores, transiciones).
- Integración: `apps/api/test/informes.int.spec.ts` — CA-01…CA-07 (aislamiento, concurrencia, trigger de inmutabilidad, programación idempotente, exportación).