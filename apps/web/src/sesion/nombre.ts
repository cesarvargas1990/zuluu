type ConNombre = { grupoNombre?: string | null; razonSocial: string };
const igual = (a: string, b: string) => a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/** El condominio solo se muestra aparte cuando su nombre difiere del de la copropiedad (si son iguales, es lo mismo). */
export const grupoAparte = (c: ConNombre): string | null =>
  c.grupoNombre && !igual(c.grupoNombre, c.razonSocial) ? c.grupoNombre : null;

/** «Condominio · Copropiedad», o solo la copropiedad cuando se llaman igual o no hay condominio. */
export const nombreCompleto = (c: ConNombre) => {
  const g = grupoAparte(c);
  return g ? `${g} · ${c.razonSocial}` : c.razonSocial;
};
