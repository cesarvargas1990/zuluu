-- REQ-024: respaldo y protección de datos. Migración aditiva.

-- Tablas globales (no pertenecen a una copropiedad, sin RLS). La API las expone solo al superadmin.
CREATE TABLE "respaldo_ejecucion" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tipo" VARCHAR(20) NOT NULL CHECK ("tipo" IN ('RESPALDO','COPIA_EXTERNA','RESTAURACION')),
  "origen" VARCHAR(12) NOT NULL CHECK ("origen" IN ('AUTOMATICO','MANUAL')),
  "inicio" TIMESTAMPTZ(3) NOT NULL, "fin" TIMESTAMPTZ(3) NOT NULL,
  "resultado" VARCHAR(10) NOT NULL CHECK ("resultado" IN ('EXITOSO','FALLIDO')),
  "nombre" VARCHAR(40), "tamano_bytes" BIGINT, "destino" VARCHAR(40), "disco_libre_mb" INTEGER,
  "operador" VARCHAR(120) NOT NULL, "motivo" VARCHAR(300), "detalle" VARCHAR(1000),
  CONSTRAINT "respaldo_ejecucion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "respaldo_ejecucion_inicio_idx" ON "respaldo_ejecucion"("inicio");

CREATE TABLE "solicitud_respaldo" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "motivo" VARCHAR(300) NOT NULL, "solicitado_por" UUID NOT NULL,
  "solicitado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "atendida_en" TIMESTAMPTZ(3),
  CONSTRAINT "solicitud_respaldo_pkey" PRIMARY KEY ("id")
);
-- Una sola solicitud pendiente a la vez.
CREATE UNIQUE INDEX "solicitud_respaldo_pendiente_key" ON "solicitud_respaldo" ((true)) WHERE "atendida_en" IS NULL;

INSERT INTO "parametro_sistema" ("clave", "valor") VALUES
  ('respaldo_politica', '{"frecuenciaHoras":24,"diarios":7,"semanales":4,"mensuales":12}'::jsonb),
  ('respaldo_ultima_alerta', '{}'::jsonb);

-- El historial lo escribe solo el dueño de la base (script del servidor).
GRANT SELECT ON "respaldo_ejecucion" TO zulu_app;
GRANT SELECT, INSERT ON "solicitud_respaldo" TO zulu_app;

-- Datos por copropiedad.
CREATE TABLE "autorizacion_datos" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "condominio_id" UUID NOT NULL,
  "titular" VARCHAR(180) NOT NULL, "documento" VARCHAR(40) NOT NULL, "finalidad" VARCHAR(500) NOT NULL,
  "version_politica" VARCHAR(40) NOT NULL, "canal" VARCHAR(20) NOT NULL,
  "otorgada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "revocada_en" TIMESTAMPTZ(3),
  "creado_por" UUID NOT NULL,
  CONSTRAINT "autorizacion_datos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "autorizacion_datos_condominio_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "autorizacion_datos_condominio_documento_idx" ON "autorizacion_datos"("condominio_id", "documento");

CREATE TABLE "solicitud_titular" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "condominio_id" UUID NOT NULL,
  "titular" VARCHAR(180) NOT NULL, "documento" VARCHAR(40) NOT NULL,
  "tipo" VARCHAR(20) NOT NULL CHECK ("tipo" IN ('CONSULTA','ACTUALIZACION','RECTIFICACION','SUPRESION','REVOCATORIA')),
  "estado" VARCHAR(20) NOT NULL DEFAULT 'RECIBIDA' CHECK ("estado" IN ('RECIBIDA','EN_TRAMITE','ATENDIDA','RECHAZADA')),
  "detalle" VARCHAR(2000) NOT NULL, "fecha_recibida" DATE NOT NULL, "fecha_limite" DATE NOT NULL,
  "prorrogada" BOOLEAN NOT NULL DEFAULT false, "respuesta" VARCHAR(2000), "creado_por" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "solicitud_titular_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "solicitud_titular_condominio_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "solicitud_titular_condominio_estado_idx" ON "solicitud_titular"("condominio_id", "estado", "fecha_limite");

DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['autorizacion_datos','solicitud_titular'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (condominio_id = app_condominio_id()) WITH CHECK (condominio_id = app_condominio_id())', t || '_tenant', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON "autorizacion_datos", "solicitud_titular" TO zulu_app;
