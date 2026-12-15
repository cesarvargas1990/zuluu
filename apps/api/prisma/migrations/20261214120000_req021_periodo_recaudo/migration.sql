-- Mes (AAAA-MM) que el propietario dice estar pagando al subir su comprobante desde el portal.
ALTER TABLE "recaudo" ADD COLUMN "periodo" VARCHAR(7);
ALTER TABLE "recaudo" ADD CONSTRAINT "recaudo_periodo_formato" CHECK ("periodo" IS NULL OR "periodo" ~ '^\d{4}-(0[1-9]|1[0-2])$');
CREATE INDEX "recaudo_condominio_id_unidad_id_periodo_idx" ON "recaudo"("condominio_id", "unidad_id", "periodo");
