import { WorldData } from './world.rules';

/** Un sitio de dentro de un lugar del mapa: una posada, una herrería… (content/sites.json). Sin NestJS ni Prisma */
export interface Site {
  id: string;
  /** Id de un lugar de world.json */
  place: string;
  /** Qué es, como se lee en pantalla: «Posada» */
  kind: string;
  name: string;
  text: string;
  /** Qué tienda de shops.json es, si se puede comprar en él */
  shop?: string;
  /** Solo lo ve el máster, hasta que abre su tienda */
  hidden?: boolean;
}

export interface SitesContent { sites: Site[]; worlds: WorldData[]; shops: { id: string }[]; markets: { id: string }[] }

export function siteProblems({ sites, worlds, shops, markets }: SitesContent): string[] {
  const problems: string[] = [];
  const places = new Set(worlds.flatMap((w) => w.places.map((p) => p.id)));
  const territories = new Set(worlds.flatMap((w) => w.territories.map((t) => t.id)));
  const shopIds = new Set(shops.map((s) => s.id));
  const counters = new Set<string>();
  for (const site of sites) {
    const where = `sites.json, "${site.id}"`;
    if (!places.has(site.place)) problems.push(`${where}: no existe el lugar "${site.place}"`);
    if (!site.kind || !site.name || !site.text) problems.push(`${where}: le falta \`kind\`, \`name\` o \`text\``);
    // La tienda abierta se guarda por id, sea de una tienda o de un sitio
    if (shopIds.has(site.id)) problems.push(`${where}: ese id ya es de una tienda`);
    if (!site.shop) continue;
    if (!shopIds.has(site.shop)) problems.push(`${where}: no existe la tienda "${site.shop}"`);
    const counter = `${site.place}/${site.shop}`;
    if (counters.has(counter)) problems.push(`${where}: en ese lugar ya hay otra tienda "${site.shop}", y venderían lo mismo`);
    counters.add(counter);
  }
  for (const { id } of markets) if (!territories.has(id)) problems.push(`markets.json: no existe el territorio "${id}"`);
  return problems;
}
