-- REQ-020 · Reuniones, transcripciones y actas
-- CreateTable
CREATE TABLE "reu_reunion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "titulo" VARCHAR(240) NOT NULL,
    "fecha_hora" TIMESTAMPTZ(3) NOT NULL,
    "lugar" VARCHAR(240),
    "orden_del_dia" VARCHAR(8000),
    "estado" VARCHAR(20) NOT NULL DEFAULT 'PROGRAMADA',
    "autoriza_grabacion" BOOLEAN NOT NULL DEFAULT false,
    "nota_autorizacion" VARCHAR(1000),
    "clave_idempotencia" VARCHAR(80) NOT NULL,
    "expediente_digital_id" UUID NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reu_reunion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_participante" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reunion_id" UUID NOT NULL,
    "nombre" VARCHAR(180) NOT NULL,
    "calidad" VARCHAR(30) NOT NULL,
    "unidad_id" UUID,
    "coeficiente" DECIMAL(9,6),
    "presente" BOOLEAN NOT NULL DEFAULT false,
    "autoriza_grabacion" BOOLEAN,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reu_participante_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_grabacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reunion_id" UUID NOT NULL,
    "nombre_archivo" VARCHAR(240) NOT NULL,
    "mime" VARCHAR(100) NOT NULL,
    "tamano" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "ruta_privada" VARCHAR(400) NOT NULL,
    "origen" VARCHAR(10) NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reu_grabacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_transcripcion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reunion_id" UUID NOT NULL,
    "grabacion_id" UUID,
    "proveedor" VARCHAR(30) NOT NULL,
    "estado" VARCHAR(15) NOT NULL DEFAULT 'PROCESANDO',
    "error" VARCHAR(500),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reu_transcripcion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_segmento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "transcripcion_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "inicio_seg" DOUBLE PRECISION,
    "fin_seg" DOUBLE PRECISION,
    "interlocutor" VARCHAR(120),
    "texto" VARCHAR(6000) NOT NULL,
    "texto_original" VARCHAR(6000) NOT NULL,
    "interlocutor_original" VARCHAR(120),
    "editado" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "reu_segmento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_segmento_edicion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "segmento_id" UUID NOT NULL,
    "texto_anterior" VARCHAR(6000) NOT NULL,
    "texto_nuevo" VARCHAR(6000) NOT NULL,
    "interlocutor_anterior" VARCHAR(120),
    "interlocutor_nuevo" VARCHAR(120),
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reu_segmento_edicion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_decision" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reunion_id" UUID NOT NULL,
    "tipo" VARCHAR(15) NOT NULL,
    "texto" VARCHAR(2000) NOT NULL,
    "votos_favor" INTEGER,
    "votos_contra" INTEGER,
    "votos_abstencion" INTEGER,
    "segmento_id" UUID,
    "estado" VARCHAR(12) NOT NULL DEFAULT 'SUGERIDA',
    "origen" VARCHAR(10) NOT NULL,
    "validado_por" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reu_decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_compromiso" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reunion_id" UUID NOT NULL,
    "texto" VARCHAR(2000) NOT NULL,
    "responsable_id" UUID,
    "responsable_nombre" VARCHAR(180),
    "fecha_limite" DATE,
    "segmento_id" UUID,
    "estado" VARCHAR(12) NOT NULL DEFAULT 'SUGERIDA',
    "origen" VARCHAR(10) NOT NULL,
    "tarea_id" UUID,
    "validado_por" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reu_compromiso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_acta" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reunion_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reu_acta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_acta_version" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "acta_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "estado" VARCHAR(15) NOT NULL DEFAULT 'BORRADOR',
    "contenido" TEXT NOT NULL,
    "origen" VARCHAR(10) NOT NULL,
    "proveedor" VARCHAR(30),
    "transcripcion_id" UUID,
    "autor_id" UUID NOT NULL,
    "motivo_devolucion" VARCHAR(1000),
    "aprobado_por" UUID,
    "aprobado_en" TIMESTAMPTZ(3),
    "publicado_por" UUID,
    "publicado_en" TIMESTAMPTZ(3),
    "huella" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reu_acta_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_firma" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "nombre" VARCHAR(180) NOT NULL,
    "cargo" VARCHAR(120) NOT NULL,
    "firmado_en" TIMESTAMPTZ(3),
    "huella" VARCHAR(64),

    CONSTRAINT "reu_firma_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_proveedor" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "finalidad" VARCHAR(15) NOT NULL,
    "proveedor" VARCHAR(30) NOT NULL,
    "endpoint" VARCHAR(300),
    "modelo" VARCHAR(120),
    "clave_cifrada" TEXT,
    "clave_ultimos4" VARCHAR(4),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "actualizado_por" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reu_proveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reu_evento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reunion_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "accion" VARCHAR(40) NOT NULL,
    "detalle" JSONB,
    "motivo" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reu_evento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reu_reunion_condominio_id_estado_idx" ON "reu_reunion"("condominio_id", "estado");

-- CreateIndex
CREATE INDEX "reu_reunion_condominio_id_fecha_hora_idx" ON "reu_reunion"("condominio_id", "fecha_hora");

-- CreateIndex
CREATE UNIQUE INDEX "reu_reunion_condominio_id_id_key" ON "reu_reunion"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_reunion_condominio_id_consecutivo_key" ON "reu_reunion"("condominio_id", "consecutivo");

-- CreateIndex
CREATE UNIQUE INDEX "reu_reunion_condominio_id_clave_idempotencia_key" ON "reu_reunion"("condominio_id", "clave_idempotencia");

-- CreateIndex
CREATE INDEX "reu_participante_condominio_id_reunion_id_idx" ON "reu_participante"("condominio_id", "reunion_id");

-- CreateIndex
CREATE INDEX "reu_grabacion_condominio_id_reunion_id_idx" ON "reu_grabacion"("condominio_id", "reunion_id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_grabacion_condominio_id_id_key" ON "reu_grabacion"("condominio_id", "id");

-- CreateIndex
CREATE INDEX "reu_transcripcion_condominio_id_reunion_id_idx" ON "reu_transcripcion"("condominio_id", "reunion_id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_transcripcion_condominio_id_id_key" ON "reu_transcripcion"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_segmento_condominio_id_id_key" ON "reu_segmento"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_segmento_transcripcion_id_orden_key" ON "reu_segmento"("transcripcion_id", "orden");

-- CreateIndex
CREATE INDEX "reu_segmento_edicion_condominio_id_segmento_id_idx" ON "reu_segmento_edicion"("condominio_id", "segmento_id");

-- CreateIndex
CREATE INDEX "reu_decision_condominio_id_reunion_id_idx" ON "reu_decision"("condominio_id", "reunion_id");

-- CreateIndex
CREATE INDEX "reu_compromiso_condominio_id_reunion_id_idx" ON "reu_compromiso"("condominio_id", "reunion_id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_acta_condominio_id_id_key" ON "reu_acta"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_acta_condominio_id_reunion_id_key" ON "reu_acta"("condominio_id", "reunion_id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_acta_version_condominio_id_id_key" ON "reu_acta_version"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_acta_version_acta_id_numero_key" ON "reu_acta_version"("acta_id", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "reu_firma_version_id_usuario_id_key" ON "reu_firma"("version_id", "usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "reu_proveedor_condominio_id_finalidad_key" ON "reu_proveedor"("condominio_id", "finalidad");

-- CreateIndex
CREATE INDEX "reu_evento_condominio_id_reunion_id_idx" ON "reu_evento"("condominio_id", "reunion_id");

-- AddForeignKey
ALTER TABLE "reu_reunion" ADD CONSTRAINT "reu_reunion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_participante" ADD CONSTRAINT "reu_participante_condominio_id_reunion_id_fkey" FOREIGN KEY ("condominio_id", "reunion_id") REFERENCES "reu_reunion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_grabacion" ADD CONSTRAINT "reu_grabacion_condominio_id_reunion_id_fkey" FOREIGN KEY ("condominio_id", "reunion_id") REFERENCES "reu_reunion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_transcripcion" ADD CONSTRAINT "reu_transcripcion_condominio_id_reunion_id_fkey" FOREIGN KEY ("condominio_id", "reunion_id") REFERENCES "reu_reunion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_segmento" ADD CONSTRAINT "reu_segmento_condominio_id_transcripcion_id_fkey" FOREIGN KEY ("condominio_id", "transcripcion_id") REFERENCES "reu_transcripcion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_segmento_edicion" ADD CONSTRAINT "reu_segmento_edicion_condominio_id_segmento_id_fkey" FOREIGN KEY ("condominio_id", "segmento_id") REFERENCES "reu_segmento"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_decision" ADD CONSTRAINT "reu_decision_condominio_id_reunion_id_fkey" FOREIGN KEY ("condominio_id", "reunion_id") REFERENCES "reu_reunion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_compromiso" ADD CONSTRAINT "reu_compromiso_condominio_id_reunion_id_fkey" FOREIGN KEY ("condominio_id", "reunion_id") REFERENCES "reu_reunion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_acta" ADD CONSTRAINT "reu_acta_condominio_id_reunion_id_fkey" FOREIGN KEY ("condominio_id", "reunion_id") REFERENCES "reu_reunion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_acta_version" ADD CONSTRAINT "reu_acta_version_condominio_id_acta_id_fkey" FOREIGN KEY ("condominio_id", "acta_id") REFERENCES "reu_acta"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_firma" ADD CONSTRAINT "reu_firma_condominio_id_version_id_fkey" FOREIGN KEY ("condominio_id", "version_id") REFERENCES "reu_acta_version"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_proveedor" ADD CONSTRAINT "reu_proveedor_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reu_evento" ADD CONSTRAINT "reu_evento_condominio_id_reunion_id_fkey" FOREIGN KEY ("condominio_id", "reunion_id") REFERENCES "reu_reunion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Permisos del rol de la aplicación: lo histórico es de solo inserción.
GRANT SELECT, INSERT, UPDATE ON "reu_reunion" TO zulu_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "reu_participante" TO zulu_app;
GRANT SELECT, INSERT ON "reu_grabacion" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reu_transcripcion" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reu_segmento" TO zulu_app;
GRANT SELECT, INSERT ON "reu_segmento_edicion" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reu_decision" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reu_compromiso" TO zulu_app;
GRANT SELECT, INSERT ON "reu_acta" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reu_acta_version" TO zulu_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "reu_firma" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reu_proveedor" TO zulu_app;
GRANT SELECT, INSERT ON "reu_evento" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['reu_reunion','reu_participante','reu_grabacion','reu_transcripcion','reu_segmento','reu_segmento_edicion','reu_decision','reu_compromiso','reu_acta','reu_acta_version','reu_firma','reu_proveedor','reu_evento']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING ("condominio_id" = app_condominio_id()) WITH CHECK ("condominio_id" = app_condominio_id())', t || '_tenant', t);
  END LOOP;
END $$;

-- Un acta fuera de borrador no cambia de texto; una publicada solo puede pasar a SUPERADA.
CREATE FUNCTION reu_acta_version_inmutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.contenido IS DISTINCT FROM NEW.contenido AND OLD.estado <> 'BORRADOR' THEN
    RAISE EXCEPTION 'El acta no se puede modificar fuera de borrador' USING ERRCODE = '23514';
  END IF;
  IF OLD.estado = 'PUBLICADA' AND NEW.estado <> 'SUPERADA' THEN
    RAISE EXCEPTION 'Acta publicada: cree una nueva versión' USING ERRCODE = '23514';
  END IF;
  IF OLD.estado IN ('ANULADA', 'SUPERADA') AND NEW.estado <> OLD.estado THEN
    RAISE EXCEPTION 'El acta ya no admite cambios de estado' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reu_acta_version_inmutable BEFORE UPDATE ON "reu_acta_version" FOR EACH ROW EXECUTE FUNCTION reu_acta_version_inmutable();

-- Una firma puesta no se modifica.
CREATE FUNCTION reu_firma_inmutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.firmado_en IS NOT NULL THEN
    RAISE EXCEPTION 'La firma ya fue registrada' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reu_firma_inmutable BEFORE UPDATE ON "reu_firma" FOR EACH ROW EXECUTE FUNCTION reu_firma_inmutable();
