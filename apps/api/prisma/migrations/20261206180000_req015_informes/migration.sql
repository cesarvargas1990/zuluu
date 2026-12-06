CREATE TABLE "informe_programacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "titulo" VARCHAR(240) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "secciones" TEXT[],
    "frecuencia" VARCHAR(20) NOT NULL,
    "proxima" DATE NOT NULL,
    "destinatarios" TEXT[],
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "informe_programacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "informe" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "titulo" VARCHAR(240) NOT NULL,
    "periodo_inicio" DATE NOT NULL,
    "periodo_fin" DATE NOT NULL,
    "programacion_id" UUID,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "informe_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "informe_version" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "informe_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'BORRADOR',
    "corte" DATE NOT NULL,
    "secciones" TEXT[],
    "filtros" JSONB NOT NULL DEFAULT '{}',
    "contenido" JSONB NOT NULL,
    "observaciones" VARCHAR(4000),
    "destinatarios" TEXT[],
    "autor_id" UUID NOT NULL,
    "aprobado_por" UUID,
    "publicado_por" UUID,
    "publicado_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "informe_version_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "informe_revision" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "decision" VARCHAR(20) NOT NULL,
    "motivo" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "informe_revision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "informe_exportacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "formato" VARCHAR(10) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "informe_exportacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "informe_evento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "informe_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "accion" VARCHAR(40) NOT NULL,
    "anterior" JSONB,
    "nuevo" JSONB,
    "motivo" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "informe_evento_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "informe_programacion_condominio_id_id_key" ON "informe_programacion"("condominio_id", "id");

CREATE INDEX "informe_condominio_id_tipo_idx" ON "informe"("condominio_id", "tipo");

CREATE UNIQUE INDEX "informe_condominio_id_id_key" ON "informe"("condominio_id", "id");

CREATE UNIQUE INDEX "informe_condominio_id_codigo_key" ON "informe"("condominio_id", "codigo");

CREATE UNIQUE INDEX "informe_programacion_id_periodo_inicio_key" ON "informe"("programacion_id", "periodo_inicio");

CREATE UNIQUE INDEX "informe_version_condominio_id_id_key" ON "informe_version"("condominio_id", "id");

CREATE UNIQUE INDEX "informe_version_informe_id_numero_key" ON "informe_version"("informe_id", "numero");

CREATE INDEX "informe_revision_condominio_id_version_id_idx" ON "informe_revision"("condominio_id", "version_id");

CREATE INDEX "informe_exportacion_condominio_id_version_id_idx" ON "informe_exportacion"("condominio_id", "version_id");

CREATE INDEX "informe_evento_condominio_id_informe_id_idx" ON "informe_evento"("condominio_id", "informe_id");

ALTER TABLE "informe_programacion" ADD CONSTRAINT "informe_programacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe" ADD CONSTRAINT "informe_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe" ADD CONSTRAINT "informe_condominio_id_programacion_id_fkey" FOREIGN KEY ("condominio_id", "programacion_id") REFERENCES "informe_programacion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe_version" ADD CONSTRAINT "informe_version_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe_version" ADD CONSTRAINT "informe_version_condominio_id_informe_id_fkey" FOREIGN KEY ("condominio_id", "informe_id") REFERENCES "informe"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe_revision" ADD CONSTRAINT "informe_revision_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe_revision" ADD CONSTRAINT "informe_revision_condominio_id_version_id_fkey" FOREIGN KEY ("condominio_id", "version_id") REFERENCES "informe_version"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe_exportacion" ADD CONSTRAINT "informe_exportacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe_exportacion" ADD CONSTRAINT "informe_exportacion_condominio_id_version_id_fkey" FOREIGN KEY ("condominio_id", "version_id") REFERENCES "informe_version"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe_evento" ADD CONSTRAINT "informe_evento_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "informe_evento" ADD CONSTRAINT "informe_evento_condominio_id_informe_id_fkey" FOREIGN KEY ("condominio_id", "informe_id") REFERENCES "informe"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Privilegios mínimos. Sin DELETE; revisiones, exportaciones y eventos son de solo inserción.
GRANT SELECT, INSERT, UPDATE ON "informe_programacion" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "informe" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "informe_version" TO zulu_app;
GRANT SELECT, INSERT ON "informe_revision" TO zulu_app;
GRANT SELECT, INSERT ON "informe_exportacion" TO zulu_app;
GRANT SELECT, INSERT ON "informe_evento" TO zulu_app;

-- Una versión publicada es inmutable (RN-04): solo puede pasar a ARCHIVADO.
CREATE OR REPLACE FUNCTION informe_version_inmutable() RETURNS trigger AS $$
BEGIN
  IF OLD.estado IN ('PUBLICADO', 'ARCHIVADO') AND (
       NEW.contenido IS DISTINCT FROM OLD.contenido OR NEW.observaciones IS DISTINCT FROM OLD.observaciones
    OR NEW.secciones IS DISTINCT FROM OLD.secciones OR NEW.filtros IS DISTINCT FROM OLD.filtros
    OR NEW.corte IS DISTINCT FROM OLD.corte OR NEW.destinatarios IS DISTINCT FROM OLD.destinatarios
    OR (OLD.estado = 'ARCHIVADO' AND NEW.estado IS DISTINCT FROM OLD.estado)
    OR (OLD.estado = 'PUBLICADO' AND NEW.estado NOT IN ('PUBLICADO', 'ARCHIVADO'))) THEN
    RAISE EXCEPTION 'Una versión publicada es inmutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER informe_version_inmutable BEFORE UPDATE ON "informe_version" FOR EACH ROW EXECUTE FUNCTION informe_version_inmutable();

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "informe_programacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "informe_programacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY informe_programacion_tenant ON "informe_programacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "informe" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "informe" FORCE ROW LEVEL SECURITY;
CREATE POLICY informe_tenant ON "informe"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "informe_version" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "informe_version" FORCE ROW LEVEL SECURITY;
CREATE POLICY informe_version_tenant ON "informe_version"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "informe_revision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "informe_revision" FORCE ROW LEVEL SECURITY;
CREATE POLICY informe_revision_tenant ON "informe_revision"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "informe_exportacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "informe_exportacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY informe_exportacion_tenant ON "informe_exportacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "informe_evento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "informe_evento" FORCE ROW LEVEL SECURITY;
CREATE POLICY informe_evento_tenant ON "informe_evento"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
