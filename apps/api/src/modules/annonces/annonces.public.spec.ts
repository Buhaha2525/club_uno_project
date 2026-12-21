import { NotFoundException } from '@nestjs/common';
import { AnnonceStatut, EtatProduit, Role, UserStatut } from '../../common/enums';
import { large, toPublicDetail } from './annonce.mapper';
import { AnnoncesController } from './annonces.controller';

const CONFIG = { webPublicUrl: 'https://secondtech.sn' } as never;
import { AnnoncesService } from './annonces.service';

const row = (o: object = {}) => ({
  id: 'a1',
  slug: 'hp-1',
  titre: 'HP',
  prix: 185000,
  negociable: true,
  etat: EtatProduit.BON_ETAT,
  categorie_nom: 'Ordinateurs portables',
  categorie_slug: 'ordinateurs-portables',
  ville: 'Dakar',
  quartier: 'Plateau',
  description: 'Bon état',
  marque: 'HP',
  annee_achat: 2022,
  couleur: null,
  reference: null,
  statut: AnnonceStatut.ACTIVE,
  publiee_le: new Date('2026-12-20T10:00:00Z'),
  vendeur_id: 'v1',
  vendeur_statut: UserStatut.ACTIF,
  vendeur_prenom: 'Moussa',
  vendeur_ville: 'Thiès',
  membre_depuis: new Date('2025-03-15T10:00:00Z'),
  annonces_actives: 2,
  ...o,
});

function setup(r: object | null) {
  const query = jest.fn(async (sql: string) =>
    sql.includes('FROM photos')
      ? [{ url: 'https://res.cloudinary.com/d/image/upload/f_auto,q_auto/v1/p', principale: true }]
      : r
        ? [r]
        : [],
  );
  const service = new AnnoncesService({ query } as never, {} as never, {} as never);
  return { service, query };
}

describe('fiche publique (US-14)', () => {
  it('large() : 1080 px pour Cloudinary, une seule fois ; URL locale inchangée', () => {
    const u = 'https://res.cloudinary.com/d/image/upload/f_auto,q_auto/v1/p';
    expect(large(u)).toBe('https://res.cloudinary.com/d/image/upload/c_limit,w_1080/f_auto,q_auto/v1/p');
    expect(large(large(u))).toBe(large(u));
    expect(large('http://localhost/uploads/x.jpg')).toBe('http://localhost/uploads/x.jpg');
  });

  it('toPublicDetail() : vendeur limité, aucun numéro', () => {
    const d = toPublicDetail(row() as never, [{ url: 'http://x/a.jpg', principale: true }], false);
    expect(d.vendeur).toEqual({
      prenom: 'Moussa',
      ville: 'Thiès',
      membreDepuis: row().membre_depuis,
      annoncesActives: 2,
    });
    expect(d.categorie).toEqual({ nom: 'Ordinateurs portables', slug: 'ordinateurs-portables' });
    expect(JSON.stringify(d)).not.toMatch(/telephone|whatsapp|vendeur_id/);
  });

  it('annonce active ou vendue : publique pour tous', async () => {
    await expect(setup(row()).service.findPublic('a1')).resolves.toMatchObject({ apercu: false, statut: 'ACTIVE' });
    await expect(setup(row({ statut: AnnonceStatut.VENDUE })).service.findPublic('a1')).resolves.toMatchObject({
      apercu: false,
    });
  });

  it('non publique : 404 pour le public et les autres vendeurs, aperçu pour le vendeur et l’admin', async () => {
    const enAttente = row({ statut: AnnonceStatut.EN_ATTENTE });
    await expect(setup(enAttente).service.findPublic('a1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(setup(enAttente).service.findPublic('a1', { id: 'v2', role: Role.VENDEUR })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(setup(enAttente).service.findPublic('a1', { id: 'v1', role: Role.VENDEUR })).resolves.toMatchObject({
      apercu: true,
    });
    await expect(setup(enAttente).service.findPublic('a1', { id: 'x', role: Role.ADMIN })).resolves.toMatchObject({
      apercu: true,
    });
    const suspendu = row({ vendeur_statut: UserStatut.SUSPENDU });
    await expect(setup(suspendu).service.findPublic('a1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(setup(null).service.findPublic('a1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('contrôleur : cache public, ou privé pour un aperçu', async () => {
    const headers: Record<string, string> = {};
    const res = { setHeader: (k: string, v: string) => (headers[k] = v) };
    const c = new AnnoncesController(setup(row()).service, CONFIG, {} as never);
    await c.findPublic('a1', undefined, res as never);
    expect(headers).toEqual({ 'Cache-Control': 'public, max-age=60', Vary: 'Authorization' });
    const c2 = new AnnoncesController(setup(row({ statut: AnnonceStatut.REJETEE })).service, CONFIG, {} as never);
    await c2.findPublic('a1', { id: 'v1', role: Role.VENDEUR }, res as never);
    expect(headers['Cache-Control']).toBe('private, no-store');
  });
});
