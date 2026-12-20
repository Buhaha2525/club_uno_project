import { randomBytes } from 'node:crypto';

/** « HP EliteBook 840 G6 – i5, 16 Go » → « hp-elitebook-840-g6-i5-16-go-3f9a2c » (suffixe aléatoire : unique). */
export function slugify(titre: string, suffix = randomBytes(3).toString('hex')): string {
  const base = titre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/, '');
  return `${base || 'annonce'}-${suffix}`;
}
