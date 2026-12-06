import { PrismaClient } from '@prisma/client';
import { ROLES } from '@zulu/shared';
import { describe, expect, it } from 'vitest';

const prisma = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });

describe('enum de roles', () => {
  it('la base admite los roles actuales y coincide con shared', async () => {
    try {
      const filas = await prisma.$queryRaw<{ rol: string }[]>`
        SELECT unnest(enum_range(NULL::"Rol"))::text AS rol
      `;
      const rolesBase = filas.map(({ rol }) => rol);

      expect(rolesBase).not.toContain('ADMINISTRADORA');
      expect(rolesBase).not.toContain('CONTADORA');
      expect([...rolesBase].sort()).toEqual([...ROLES].sort());
    } finally {
      await prisma.$disconnect();
    }
  });
});
