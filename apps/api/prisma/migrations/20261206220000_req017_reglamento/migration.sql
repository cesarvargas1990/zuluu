CREATE TABLE "reg_norma" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "titulo" VARCHAR(240) NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reg_norma_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reg_norma_version" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "norma_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'BORRADOR',
    "vigencia_desde" DATE,
    "vigencia_hasta" DATE,
    "acto_aprobacion" VARCHAR(240),
    "fecha_aprobacion" DATE,
    "publicado_en" TIMESTAMPTZ(3),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reg_norma_version_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reg_articulo" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "titulo" VARCHAR(240),
    "texto" VARCHAR(8000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reg_articulo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reg_caso" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "unidad_id" UUID,
    "propietario_id" UUID,
    "involucrados" VARCHAR(1000) NOT NULL,
    "hechos" VARCHAR(4000) NOT NULL,
    "fecha_hechos" DATE NOT NULL,
    "articulo_id" UUID NOT NULL,
    "responsable_id" UUID,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'RADICADO',
    "motivo_cierre" VARCHAR(1000),
    "reincidencia_de_id" UUID,
    "pqrs_caso_id" UUID,
    "expediente_juridico_id" UUID,
    "clave_idempotencia" VARCHAR(80) NOT NULL,
    "expediente_digital_id" UUID NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reg_caso_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reg_actuacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "caso_id" UUID NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "actor_id" UUID NOT NULL,
    "descripcion" VARCHAR(4000),
    "soporte" VARCHAR(240),
    "anterior" JSONB,
    "nuevo" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reg_actuacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reg_notificacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "caso_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "canal" VARCHAR(20) NOT NULL,
    "constancia" VARCHAR(1000) NOT NULL,
    "fecha_notificacion" DATE NOT NULL,
    "termino_dias" INTEGER,
    "vence" DATE,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reg_notificacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reg_revision" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "caso_id" UUID NOT NULL,
    "revisor_id" UUID NOT NULL,
    "garantias" JSONB NOT NULL,
    "resultado" VARCHAR(20) NOT NULL,
    "observacion" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reg_revision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reg_decision" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "caso_id" UUID NOT NULL,
    "organo" VARCHAR(30) NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "acta" VARCHAR(240) NOT NULL,
    "motivacion" VARCHAR(4000) NOT NULL,
    "resultado" VARCHAR(1000) NOT NULL,
    "reincidencia_de_id" UUID,
    "decidido_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reg_decision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reg_recurso" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "decision_id" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "soporte" VARCHAR(240),
    "descripcion" VARCHAR(4000) NOT NULL,
    "resultado" VARCHAR(20),
    "motivacion" VARCHAR(4000),
    "resuelto_por" UUID,
    "resuelto_en" TIMESTAMPTZ(3),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reg_recurso_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reg_compromiso" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "caso_id" UUID NOT NULL,
    "descripcion" VARCHAR(2000) NOT NULL,
    "responsable" VARCHAR(180) NOT NULL,
    "plazo" DATE NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    "evidencia" VARCHAR(1000),
    "verificado_por" UUID,
    "verificado_en" TIMESTAMPTZ(3),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reg_compromiso_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reg_norma_condominio_id_id_key" ON "reg_norma"("condominio_id", "id");

CREATE UNIQUE INDEX "reg_norma_condominio_id_titulo_key" ON "reg_norma"("condominio_id", "titulo");

CREATE UNIQUE INDEX "reg_norma_version_condominio_id_id_key" ON "reg_norma_version"("condominio_id", "id");

CREATE UNIQUE INDEX "reg_norma_version_norma_id_numero_key" ON "reg_norma_version"("norma_id", "numero");

CREATE UNIQUE INDEX "reg_articulo_condominio_id_id_key" ON "reg_articulo"("condominio_id", "id");

CREATE UNIQUE INDEX "reg_articulo_version_id_numero_key" ON "reg_articulo"("version_id", "numero");

CREATE INDEX "reg_caso_condominio_id_estado_idx" ON "reg_caso"("condominio_id", "estado");

CREATE UNIQUE INDEX "reg_caso_condominio_id_id_key" ON "reg_caso"("condominio_id", "id");

CREATE UNIQUE INDEX "reg_caso_condominio_id_codigo_key" ON "reg_caso"("condominio_id", "codigo");

CREATE UNIQUE INDEX "reg_caso_condominio_id_clave_idempotencia_key" ON "reg_caso"("condominio_id", "clave_idempotencia");

CREATE UNIQUE INDEX "reg_caso_condominio_id_expediente_digital_id_key" ON "reg_caso"("condominio_id", "expediente_digital_id");

CREATE INDEX "reg_actuacion_condominio_id_caso_id_idx" ON "reg_actuacion"("condominio_id", "caso_id");

CREATE INDEX "reg_notificacion_condominio_id_caso_id_idx" ON "reg_notificacion"("condominio_id", "caso_id");

CREATE INDEX "reg_revision_condominio_id_caso_id_idx" ON "reg_revision"("condominio_id", "caso_id");

CREATE INDEX "reg_decision_condominio_id_caso_id_idx" ON "reg_decision"("condominio_id", "caso_id");

CREATE UNIQUE INDEX "reg_decision_condominio_id_id_key" ON "reg_decision"("condominio_id", "id");

CREATE INDEX "reg_recurso_condominio_id_decision_id_idx" ON "reg_recurso"("condominio_id", "decision_id");

CREATE INDEX "reg_compromiso_condominio_id_caso_id_idx" ON "reg_compromiso"("condominio_id", "caso_id");

ALTER TABLE "reg_norma" ADD CONSTRAINT "reg_norma_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_norma_version" ADD CONSTRAINT "reg_norma_version_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_norma_version" ADD CONSTRAINT "reg_norma_version_condominio_id_norma_id_fkey" FOREIGN KEY ("condominio_id", "norma_id") REFERENCES "reg_norma"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_articulo" ADD CONSTRAINT "reg_articulo_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_articulo" ADD CONSTRAINT "reg_articulo_condominio_id_version_id_fkey" FOREIGN KEY ("condominio_id", "version_id") REFERENCES "reg_norma_version"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_caso" ADD CONSTRAINT "reg_caso_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_caso" ADD CONSTRAINT "reg_caso_condominio_id_unidad_id_fkey" FOREIGN KEY ("condominio_id", "unidad_id") REFERENCES "unidad_privada"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_caso" ADD CONSTRAINT "reg_caso_condominio_id_propietario_id_fkey" FOREIGN KEY ("condominio_id", "propietario_id") REFERENCES "propietario"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_caso" ADD CONSTRAINT "reg_caso_condominio_id_articulo_id_fkey" FOREIGN KEY ("condominio_id", "articulo_id") REFERENCES "reg_articulo"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_caso" ADD CONSTRAINT "reg_caso_condominio_id_expediente_digital_id_fkey" FOREIGN KEY ("condominio_id", "expediente_digital_id") REFERENCES "expediente_digital"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_actuacion" ADD CONSTRAINT "reg_actuacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_actuacion" ADD CONSTRAINT "reg_actuacion_condominio_id_caso_id_fkey" FOREIGN KEY ("condominio_id", "caso_id") REFERENCES "reg_caso"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_notificacion" ADD CONSTRAINT "reg_notificacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_notificacion" ADD CONSTRAINT "reg_notificacion_condominio_id_caso_id_fkey" FOREIGN KEY ("condominio_id", "caso_id") REFERENCES "reg_caso"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_revision" ADD CONSTRAINT "reg_revision_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_revision" ADD CONSTRAINT "reg_revision_condominio_id_caso_id_fkey" FOREIGN KEY ("condominio_id", "caso_id") REFERENCES "reg_caso"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_decision" ADD CONSTRAINT "reg_decision_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_decision" ADD CONSTRAINT "reg_decision_condominio_id_caso_id_fkey" FOREIGN KEY ("condominio_id", "caso_id") REFERENCES "reg_caso"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_recurso" ADD CONSTRAINT "reg_recurso_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_recurso" ADD CONSTRAINT "reg_recurso_condominio_id_decision_id_fkey" FOREIGN KEY ("condominio_id", "decision_id") REFERENCES "reg_decision"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_compromiso" ADD CONSTRAINT "reg_compromiso_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reg_compromiso" ADD CONSTRAINT "reg_compromiso_condominio_id_caso_id_fkey" FOREIGN KEY ("condominio_id", "caso_id") REFERENCES "reg_caso"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Privilegios mínimos. Sin DELETE; articulado, cronología, notificaciones, revisiones y decisiones son de solo inserción.
GRANT SELECT, INSERT ON "reg_norma" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reg_norma_version" TO zulu_app;
GRANT SELECT, INSERT ON "reg_articulo" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reg_caso" TO zulu_app;
GRANT SELECT, INSERT ON "reg_actuacion" TO zulu_app;
GRANT SELECT, INSERT ON "reg_notificacion" TO zulu_app;
GRANT SELECT, INSERT ON "reg_revision" TO zulu_app;
GRANT SELECT, INSERT ON "reg_decision" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reg_recurso" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "reg_compromiso" TO zulu_app;

-- Una versión normativa solo admite artículos mientras es borrador: lo publicado no se sobrescribe (RN-01).
CREATE OR REPLACE FUNCTION reg_articulo_solo_borrador() RETURNS trigger AS $$
BEGIN
  IF (SELECT estado FROM reg_norma_version WHERE id = NEW.version_id) <> 'BORRADOR' THEN
    RAISE EXCEPTION 'La versión normativa ya no es un borrador';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER reg_articulo_solo_borrador BEFORE INSERT ON "reg_articulo" FOR EACH ROW EXECUTE FUNCTION reg_articulo_solo_borrador();

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "reg_norma" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_norma" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_norma_tenant ON "reg_norma"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "reg_norma_version" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_norma_version" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_norma_version_tenant ON "reg_norma_version"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "reg_articulo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_articulo" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_articulo_tenant ON "reg_articulo"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "reg_caso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_caso" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_caso_tenant ON "reg_caso"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "reg_actuacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_actuacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_actuacion_tenant ON "reg_actuacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "reg_notificacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_notificacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_notificacion_tenant ON "reg_notificacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "reg_revision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_revision" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_revision_tenant ON "reg_revision"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "reg_decision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_decision" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_decision_tenant ON "reg_decision"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "reg_recurso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_recurso" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_recurso_tenant ON "reg_recurso"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "reg_compromiso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reg_compromiso" FORCE ROW LEVEL SECURITY;
CREATE POLICY reg_compromiso_tenant ON "reg_compromiso"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
