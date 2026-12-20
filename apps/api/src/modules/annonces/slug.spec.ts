import { slugify } from './slug';

describe('slugify', () => {
  it.each([
    ['HP EliteBook 840 G6 – i5, 16 Go', 'hp-elitebook-840-g6-i5-16-go-abc123'],
    ['Téléphone Samsung « neuf » !', 'telephone-samsung-neuf-abc123'],
    ['   ', 'annonce-abc123'],
  ])('%s → %s', (t, s) => expect(slugify(t, 'abc123')).toBe(s));

  it('ajoute un suffixe aléatoire de 6 caractères', () => {
    expect(slugify('PC portable')).toMatch(/^pc-portable-[0-9a-f]{6}$/);
  });
});
