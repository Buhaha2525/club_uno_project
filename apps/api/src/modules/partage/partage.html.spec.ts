import { AnnonceStatut, EtatProduit } from '../../common/enums';
import { html, ogDescription, ogImage, pageIntrouvable, pagePartage, prixFcfa } from './partage.html';

const annonce = (o: object = {}) =>
  ({
    id: 'a1',
    slug: 'hp-1',
    titre: 'HP EliteBook',
    prix: 185000,
    negociable: false,
    etat: EtatProduit.NEUF,
    ville: 'Thiès',
    description: 'Neuf sous blister.',
    statut: AnnonceStatut.ACTIVE,
    photos: [{ url: 'http://localhost:3000/uploads/annonces/x/a.jpg', thumb: '', principale: true }],
    ...o,
  }) as never;

describe('page de partage (US-16)', () => {
  it('ogImage : recadrage 1200×630 en JPEG pour Cloudinary, quelles que soient les transformations', () => {
    const base = 'https://res.cloudinary.com/d/image/upload/';
    expect(ogImage(`${base}c_limit,w_1080/f_auto,q_auto/v12/p/x`)).toBe(
      `${base}c_fill,g_auto,w_1200,h_630/f_jpg,q_auto/v12/p/x`,
    );
    expect(ogImage(`${base}v12/p/x`)).toBe(`${base}c_fill,g_auto,w_1200,h_630/f_jpg,q_auto/v12/p/x`);
    expect(ogImage('http://localhost:3000/uploads/a.jpg')).toBe('http://localhost:3000/uploads/a.jpg');
  });

  it('photo locale : pas de dimensions annoncées (elle n’est pas recadrée)', () => {
    const h = pagePartage(annonce(), 'https://s.sn/annonce/hp-1-a1', 'https://api.s.sn/partage/annonce/a1');
    expect(h).toContain('og:image" content="http://localhost:3000/uploads/annonces/x/a.jpg"');
    expect(h).not.toContain('og:image:width');
    expect(h).not.toContain('og:image:type');
  });

  it('description, prix, échappement, page introuvable', () => {
    expect(ogDescription(annonce())).toBe('Neuf · Thiès — Neuf sous blister.');
    expect(prixFcfa(1500000)).toBe('1 500 000 FCFA');
    expect(html(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
    expect(pageIntrouvable('https://s.sn')).toContain('<meta name="robots" content="noindex" />');
  });
});
