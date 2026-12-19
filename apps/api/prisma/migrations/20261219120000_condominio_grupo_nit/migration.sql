-- NIT del condominio (agrupador de copropiedades). Opcional y único.
ALTER TABLE "condominio_grupo" ADD COLUMN "nit" VARCHAR(40);
CREATE UNIQUE INDEX "condominio_grupo_nit_key" ON "condominio_grupo"("nit");
