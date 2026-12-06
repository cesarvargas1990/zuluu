-- Renombra los roles ADMINISTRADORA -> ADMINISTRADOR y CONTADORA -> CONTADOR conservando los datos.
-- Todo en una sola transacción: si algo falla, la RLS no queda sin forzar.
-- La bitácora de auditoría es append-only y NO se modifica (conserva los códigos históricos).
BEGIN;

-- Las columnas de tipo "Rol" (membresia.rol) quedan convertidas con el renombrado del valor.
ALTER TYPE "Rol" RENAME VALUE 'ADMINISTRADORA' TO 'ADMINISTRADOR';
ALTER TYPE "Rol" RENAME VALUE 'CONTADORA' TO 'CONTADOR';

-- Con RLS forzada, un UPDATE del dueño no superusuario afectaría 0 filas en silencio.
ALTER TABLE "gasto_nivel" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "gasto_solicitud" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "gasto_autorizacion" NO FORCE ROW LEVEL SECURITY;

-- Roles guardados como texto.
UPDATE "gasto_nivel"
SET "rol" = CASE "rol" WHEN 'ADMINISTRADORA' THEN 'ADMINISTRADOR' ELSE 'CONTADOR' END
WHERE "rol" IN ('ADMINISTRADORA', 'CONTADORA');

UPDATE "gasto_autorizacion"
SET "rol_requerido" = CASE "rol_requerido" WHEN 'ADMINISTRADORA' THEN 'ADMINISTRADOR' ELSE 'CONTADOR' END
WHERE "rol_requerido" IN ('ADMINISTRADORA', 'CONTADORA');

-- Roles guardados en la instantánea JSON de niveles: [{ "orden": 1, "rol": "..." }].
UPDATE "gasto_solicitud"
SET "niveles" = (
  SELECT jsonb_agg(
    CASE t.nivel ->> 'rol'
      WHEN 'ADMINISTRADORA' THEN jsonb_set(t.nivel, '{rol}', '"ADMINISTRADOR"')
      WHEN 'CONTADORA' THEN jsonb_set(t.nivel, '{rol}', '"CONTADOR"')
      ELSE t.nivel
    END
    ORDER BY t.posicion
  )
  FROM jsonb_array_elements("gasto_solicitud"."niveles") WITH ORDINALITY AS t(nivel, posicion)
)
WHERE "niveles" @> '[{"rol": "ADMINISTRADORA"}]' OR "niveles" @> '[{"rol": "CONTADORA"}]';

-- Verificación (todavía sin FORCE, para que el dueño vea todas las filas).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "gasto_nivel" WHERE "rol" IN ('ADMINISTRADORA', 'CONTADORA'))
    OR EXISTS (SELECT 1 FROM "gasto_autorizacion" WHERE "rol_requerido" IN ('ADMINISTRADORA', 'CONTADORA'))
    OR EXISTS (SELECT 1 FROM "gasto_solicitud"
               WHERE "niveles" @> '[{"rol": "ADMINISTRADORA"}]' OR "niveles" @> '[{"rol": "CONTADORA"}]')
  THEN
    RAISE EXCEPTION 'Quedaron roles sin renombrar';
  END IF;
END $$;

ALTER TABLE "gasto_nivel" FORCE ROW LEVEL SECURITY;
ALTER TABLE "gasto_solicitud" FORCE ROW LEVEL SECURITY;
ALTER TABLE "gasto_autorizacion" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_class
      WHERE oid IN ('gasto_nivel'::regclass, 'gasto_solicitud'::regclass, 'gasto_autorizacion'::regclass)
        AND relrowsecurity AND relforcerowsecurity) <> 3
  THEN
    RAISE EXCEPTION 'La RLS forzada no quedó restablecida';
  END IF;
END $$;

COMMIT;
