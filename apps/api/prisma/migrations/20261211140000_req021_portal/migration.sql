-- REQ-021: portal de propietarios (acceso por unidad, comunicados y visitantes).
-- AlterEnum
ALTER TYPE "Rol" ADD VALUE 'PROPIETARIO';

-- CreateTable
CREATE TABLE "portal_acceso" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "unidad_id" UUID NOT NULL,
    "propietario_id" UUID,
    "perfil" VARCHAR(20) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_acceso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_comunicado" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "cuerpo" VARCHAR(8000) NOT NULL,
    "publicado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anulado_en" TIMESTAMPTZ(3),
    "anulado_motivo" VARCHAR(500),
    "creado_por" UUID NOT NULL,

    CONSTRAINT "portal_comunicado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_visitante" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "unidad_id" UUID NOT NULL,
    "solicitante_id" UUID NOT NULL,
    "nombre" VARCHAR(180) NOT NULL,
    "documento" VARCHAR(40),
    "placa" VARCHAR(12),
    "fecha_visita" DATE NOT NULL,
    "motivo" VARCHAR(300),
    "estado" VARCHAR(20) NOT NULL DEFAULT 'AUTORIZADA',
    "cancelado_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_visitante_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "portal_acceso_condominio_id_usuario_id_activo_idx" ON "portal_acceso"("condominio_id", "usuario_id", "activo");

-- CreateIndex
CREATE UNIQUE INDEX "portal_acceso_condominio_id_usuario_id_unidad_id_key" ON "portal_acceso"("condominio_id", "usuario_id", "unidad_id");

-- CreateIndex
CREATE INDEX "portal_comunicado_condominio_id_publicado_en_idx" ON "portal_comunicado"("condominio_id", "publicado_en");

-- CreateIndex
CREATE INDEX "portal_visitante_condominio_id_unidad_id_fecha_visita_idx" ON "portal_visitante"("condominio_id", "unidad_id", "fecha_visita");

-- CreateIndex
CREATE INDEX "portal_visitante_condominio_id_solicitante_id_idx" ON "portal_visitante"("condominio_id", "solicitante_id");

-- AddForeignKey
ALTER TABLE "portal_acceso" ADD CONSTRAINT "portal_acceso_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_acceso" ADD CONSTRAINT "portal_acceso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_acceso" ADD CONSTRAINT "portal_acceso_condominio_id_unidad_id_fkey" FOREIGN KEY ("condominio_id", "unidad_id") REFERENCES "unidad_privada"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_comunicado" ADD CONSTRAINT "portal_comunicado_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_visitante" ADD CONSTRAINT "portal_visitante_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_visitante" ADD CONSTRAINT "portal_visitante_condominio_id_unidad_id_fkey" FOREIGN KEY ("condominio_id", "unidad_id") REFERENCES "unidad_privada"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Perfiles válidos y estados.
ALTER TABLE "portal_acceso" ADD CONSTRAINT "portal_acceso_perfil_chk" CHECK ("perfil" IN ('PROPIETARIO', 'ARRENDATARIO', 'RESIDENTE'));
ALTER TABLE "portal_comunicado" ADD CONSTRAINT "portal_comunicado_tipo_chk" CHECK ("tipo" IN ('CIRCULAR', 'COMUNICADO', 'CONVOCATORIA'));
ALTER TABLE "portal_visitante" ADD CONSTRAINT "portal_visitante_estado_chk" CHECK ("estado" IN ('AUTORIZADA', 'CANCELADA'));

-- El rol de aplicación crea y actualiza; nunca borra (se desactiva o se anula).
GRANT SELECT, INSERT, UPDATE ON "portal_acceso" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "portal_comunicado" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "portal_visitante" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "portal_acceso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "portal_acceso" FORCE ROW LEVEL SECURITY;
CREATE POLICY portal_acceso_tenant ON "portal_acceso"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "portal_comunicado" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "portal_comunicado" FORCE ROW LEVEL SECURITY;
CREATE POLICY portal_comunicado_tenant ON "portal_comunicado"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "portal_visitante" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "portal_visitante" FORCE ROW LEVEL SECURITY;
CREATE POLICY portal_visitante_tenant ON "portal_visitante"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
