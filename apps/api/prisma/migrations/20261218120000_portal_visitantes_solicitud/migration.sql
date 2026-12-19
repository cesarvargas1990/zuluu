-- Los visitantes pasan a ser solicitudes que la Administración autoriza o rechaza.
-- Las filas existentes conservan su estado (AUTORIZADA / CANCELADA).
ALTER TABLE "portal_visitante" ALTER COLUMN "estado" SET DEFAULT 'SOLICITADA';
ALTER TABLE "portal_visitante" ADD COLUMN "resuelto_por" UUID;
ALTER TABLE "portal_visitante" ADD COLUMN "resuelto_en" TIMESTAMPTZ(3);
ALTER TABLE "portal_visitante" ADD COLUMN "motivo_decision" VARCHAR(300);
ALTER TABLE "portal_visitante" DROP CONSTRAINT "portal_visitante_estado_chk";
ALTER TABLE "portal_visitante" ADD CONSTRAINT "portal_visitante_estado_chk"
  CHECK ("estado" IN ('SOLICITADA', 'AUTORIZADA', 'RECHAZADA', 'CANCELADA'));
