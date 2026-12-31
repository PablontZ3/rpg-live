/**
 * Reglas puras del origen y la fe de un personaje (sin NestJS ni Prisma). Las
 * opciones viven en content/origins.json y content/faiths.json; el formato está
 * en content/README.md. Son solo historia: nada de esto cambia una tirada.
 */

export interface FaithDefinition {
  id: string;
  name: string;
  region: string; // agrupa en pantalla
  description: string;
}

/** Con el id de un territorio de world.json, es ese; con otro, no sale en el mapa */
export interface OriginDefinition extends FaithDefinition {
  faiths: string[]; // lo que más se cree allí: sale primero al elegir la fe
  races?: string[]; // de quién es la tierra: les sale primero al elegir el origen
}

/** Errores típicos al editar origins.json y faiths.json a mano */
export function originProblems(origins: OriginDefinition[], faiths: FaithDefinition[], known: { territories: string[]; races: string[] }): string[] {
  const incomplete = (file: string, entries: FaithDefinition[]) =>
    entries.flatMap((e) => (['name', 'region', 'description'] as const).filter((field) => !e[field]).map((field) => `${file}, "${e.id}": le falta \`${field}\``));
  const missing = (owner: string, what: string, ids: string[], all: string[]) =>
    ids.filter((id) => !all.includes(id)).map((id) => `origins.json, "${owner}": no existe la ${what} "${id}"`);
  const faithIds = faiths.map((f) => f.id);
  return [
    ...incomplete('origins.json', origins),
    ...incomplete('faiths.json', faiths),
    ...origins.flatMap((o) => [...missing(o.id, 'fe', o.faiths ?? [], faithIds), ...missing(o.id, 'raza', o.races ?? [], known.races)]),
    ...known.territories.filter((id) => !origins.some((o) => o.id === id)).map((id) => `origins.json: falta el territorio "${id}" de world.json`),
  ];
}
