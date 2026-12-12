-- CreateTable
CREATE TABLE "gen_plantilla" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "codigo" VARCHAR(40) NOT NULL,
    "nombre" VARCHAR(160) NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "descripcion" VARCHAR(500),
    "origen" VARCHAR(10) NOT NULL DEFAULT 'PROPIA',
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "gen_plantilla_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gen_plantilla_version" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "plantilla_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "asunto" VARCHAR(300) NOT NULL,
    "contenido" VARCHAR(20000) NOT NULL,
    "estado" VARCHAR(10) NOT NULL DEFAULT 'BORRADOR',
    "creado_por" UUID NOT NULL,
    "publicada_por" UUID,
    "publicada_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gen_plantilla_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gen_firma" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "nombre" VARCHAR(160) NOT NULL,
    "cargo" VARCHAR(120) NOT NULL,
    "imagen_data" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gen_firma_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gen_documento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "titulo" VARCHAR(240) NOT NULL,
    "plantilla_version_id" UUID,
    "estado" VARCHAR(12) NOT NULL DEFAULT 'BORRADOR',
    "unidad_id" UUID,
    "propietario_id" UUID,
    "pqrs_caso_id" UUID,
    "expediente_juridico_id" UUID,
    "proveedor_id" UUID,
    "contrato_id" UUID,
    "manuales" JSONB NOT NULL DEFAULT '{}',
    "clave_idempotencia" VARCHAR(80),
    "creado_por" UUID NOT NULL,
    "aprobado_por" UUID,
    "aprobado_en" TIMESTAMPTZ(3),
    "version_aprobada" INTEGER,
    "firma_id" UUID,
    "motivo_decision" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "gen_documento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gen_documento_version" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "documento_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "asunto" VARCHAR(300) NOT NULL,
    "contenido" VARCHAR(40000) NOT NULL,
    "origen" VARCHAR(10) NOT NULL,
    "pendientes" JSONB NOT NULL DEFAULT '[]',
    "autor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gen_documento_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gen_exportacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "documento_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "formato" VARCHAR(5) NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gen_exportacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gen_envio" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "documento_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "propietario_id" UUID,
    "destinatario_nombre" VARCHAR(180),
    "destinatario_correo" VARCHAR(180) NOT NULL,
    "estado" VARCHAR(10) NOT NULL DEFAULT 'PENDIENTE',
    "error" VARCHAR(300),
    "enviado_por" UUID NOT NULL,
    "enviado_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gen_envio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gen_evento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "documento_id" UUID NOT NULL,
    "accion" VARCHAR(30) NOT NULL,
    "actor_id" UUID NOT NULL,
    "motivo" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gen_evento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "gen_plantilla_condominio_id_id_key" ON "gen_plantilla"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "gen_plantilla_condominio_id_codigo_key" ON "gen_plantilla"("condominio_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "gen_plantilla_version_condominio_id_id_key" ON "gen_plantilla_version"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "gen_plantilla_version_condominio_id_plantilla_id_numero_key" ON "gen_plantilla_version"("condominio_id", "plantilla_id", "numero");

-- CreateIndex
CREATE INDEX "gen_firma_condominio_id_usuario_id_activa_idx" ON "gen_firma"("condominio_id", "usuario_id", "activa");

-- CreateIndex
CREATE UNIQUE INDEX "gen_firma_condominio_id_id_key" ON "gen_firma"("condominio_id", "id");

-- CreateIndex
CREATE INDEX "gen_documento_condominio_id_tipo_estado_idx" ON "gen_documento"("condominio_id", "tipo", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "gen_documento_condominio_id_id_key" ON "gen_documento"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "gen_documento_condominio_id_consecutivo_key" ON "gen_documento"("condominio_id", "consecutivo");

-- CreateIndex
CREATE UNIQUE INDEX "gen_documento_condominio_id_clave_idempotencia_key" ON "gen_documento"("condominio_id", "clave_idempotencia");

-- CreateIndex
CREATE UNIQUE INDEX "gen_documento_version_condominio_id_documento_id_numero_key" ON "gen_documento_version"("condominio_id", "documento_id", "numero");

-- CreateIndex
CREATE INDEX "gen_exportacion_condominio_id_documento_id_idx" ON "gen_exportacion"("condominio_id", "documento_id");

-- CreateIndex
CREATE UNIQUE INDEX "gen_envio_condominio_id_documento_id_version_destinatario_c_key" ON "gen_envio"("condominio_id", "documento_id", "version", "destinatario_correo");

-- CreateIndex
CREATE INDEX "gen_evento_condominio_id_documento_id_idx" ON "gen_evento"("condominio_id", "documento_id");

-- AddForeignKey
ALTER TABLE "gen_plantilla" ADD CONSTRAINT "gen_plantilla_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_plantilla_version" ADD CONSTRAINT "gen_plantilla_version_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_plantilla_version" ADD CONSTRAINT "gen_plantilla_version_condominio_id_plantilla_id_fkey" FOREIGN KEY ("condominio_id", "plantilla_id") REFERENCES "gen_plantilla"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_firma" ADD CONSTRAINT "gen_firma_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_documento" ADD CONSTRAINT "gen_documento_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_documento" ADD CONSTRAINT "gen_documento_condominio_id_plantilla_version_id_fkey" FOREIGN KEY ("condominio_id", "plantilla_version_id") REFERENCES "gen_plantilla_version"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_documento_version" ADD CONSTRAINT "gen_documento_version_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_documento_version" ADD CONSTRAINT "gen_documento_version_condominio_id_documento_id_fkey" FOREIGN KEY ("condominio_id", "documento_id") REFERENCES "gen_documento"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_exportacion" ADD CONSTRAINT "gen_exportacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_exportacion" ADD CONSTRAINT "gen_exportacion_condominio_id_documento_id_fkey" FOREIGN KEY ("condominio_id", "documento_id") REFERENCES "gen_documento"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_envio" ADD CONSTRAINT "gen_envio_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_envio" ADD CONSTRAINT "gen_envio_condominio_id_documento_id_fkey" FOREIGN KEY ("condominio_id", "documento_id") REFERENCES "gen_documento"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_evento" ADD CONSTRAINT "gen_evento_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gen_evento" ADD CONSTRAINT "gen_evento_condominio_id_documento_id_fkey" FOREIGN KEY ("condominio_id", "documento_id") REFERENCES "gen_documento"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Valores válidos.
ALTER TABLE "gen_plantilla" ADD CONSTRAINT "gen_plantilla_tipo_chk" CHECK ("tipo" IN ('COMUNICADO','CIRCULAR','CERTIFICACION','CARTA','RESPUESTA_PQRS','REQUERIMIENTO_PAGO','NOTIFICACION_JURIDICA'));
ALTER TABLE "gen_plantilla" ADD CONSTRAINT "gen_plantilla_origen_chk" CHECK ("origen" IN ('MODELO','PROPIA'));
ALTER TABLE "gen_plantilla_version" ADD CONSTRAINT "gen_plantilla_version_estado_chk" CHECK ("estado" IN ('BORRADOR','PUBLICADA','SUPERADA'));
ALTER TABLE "gen_documento" ADD CONSTRAINT "gen_documento_tipo_chk" CHECK ("tipo" IN ('COMUNICADO','CIRCULAR','CERTIFICACION','CARTA','RESPUESTA_PQRS','REQUERIMIENTO_PAGO','NOTIFICACION_JURIDICA'));
ALTER TABLE "gen_documento" ADD CONSTRAINT "gen_documento_estado_chk" CHECK ("estado" IN ('BORRADOR','EN_REVISION','APROBADO','ANULADO'));
ALTER TABLE "gen_documento_version" ADD CONSTRAINT "gen_documento_version_origen_chk" CHECK ("origen" IN ('GENERADA','EDICION'));
ALTER TABLE "gen_exportacion" ADD CONSTRAINT "gen_exportacion_formato_chk" CHECK ("formato" IN ('PDF','WORD'));
ALTER TABLE "gen_envio" ADD CONSTRAINT "gen_envio_estado_chk" CHECK ("estado" IN ('PENDIENTE','ENVIADO','FALLIDO'));
-- Una sola firma activa por persona.
CREATE UNIQUE INDEX "gen_firma_usuario_activa_key" ON "gen_firma"("condominio_id", "usuario_id") WHERE "activa";

-- El rol de aplicación nunca borra. Versiones, exportaciones y eventos son de solo inserción.
GRANT SELECT, INSERT, UPDATE ON "gen_plantilla" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "gen_plantilla_version" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "gen_firma" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "gen_documento" TO zulu_app;
GRANT SELECT, INSERT ON "gen_documento_version" TO zulu_app;
GRANT SELECT, INSERT ON "gen_exportacion" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "gen_envio" TO zulu_app;
GRANT SELECT, INSERT ON "gen_evento" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['gen_plantilla','gen_plantilla_version','gen_firma','gen_documento','gen_documento_version','gen_exportacion','gen_envio','gen_evento'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (condominio_id = app_condominio_id()) WITH CHECK (condominio_id = app_condominio_id())', t || '_tenant', t);
  END LOOP;
END $$;

-- Una versión de plantilla publicada o superada no cambia su texto; solo pasa de PUBLICADA a SUPERADA.
CREATE OR REPLACE FUNCTION gen_plantilla_version_inmutable() RETURNS trigger AS $$
BEGIN
  IF OLD.estado <> 'BORRADOR' AND (NEW.contenido IS DISTINCT FROM OLD.contenido OR NEW.asunto IS DISTINCT FROM OLD.asunto OR NEW.numero IS DISTINCT FROM OLD.numero) THEN
    RAISE EXCEPTION 'La versión publicada no se modifica' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER gen_plantilla_version_inmutable BEFORE UPDATE ON "gen_plantilla_version" FOR EACH ROW EXECUTE FUNCTION gen_plantilla_version_inmutable();
