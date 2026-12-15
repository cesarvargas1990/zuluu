-- REQ-024: textos legales por copropiedad y destinos externos configurables. Migración aditiva.
INSERT INTO "parametro_sistema" ("clave", "valor")
VALUES ('respaldo_destinos', '{"correo":"","s3Uri":"","s3Endpoint":"","latidoUrl":""}'::jsonb);

CREATE TABLE "texto_datos" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "condominio_id" UUID NOT NULL,
  "version" VARCHAR(40) NOT NULL, "politica" TEXT NOT NULL, "autorizacion" TEXT NOT NULL,
  "aprobado_por" VARCHAR(180), "creado_por" UUID NOT NULL,
  "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "texto_datos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "texto_datos_condominio_version_key" UNIQUE ("condominio_id", "version"),
  CONSTRAINT "texto_datos_condominio_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
ALTER TABLE "texto_datos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "texto_datos" FORCE ROW LEVEL SECURITY;
CREATE POLICY "texto_datos_tenant" ON "texto_datos" USING (condominio_id = app_condominio_id()) WITH CHECK (condominio_id = app_condominio_id());
GRANT SELECT, INSERT ON "texto_datos" TO zulu_app;
