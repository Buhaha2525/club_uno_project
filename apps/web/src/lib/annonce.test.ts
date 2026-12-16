import { DepotForm, EMPTY_FORM, firstInvalidStep, formatPrix, validateStep } from './annonce';

const valid: DepotForm = {
  ...EMPTY_FORM,
  titre: 'HP EliteBook 840 G6',
  categorieId: 'c1',
  etat: 'BON_ETAT',
  description: 'x'.repeat(80),
  prix: '185000',
  ville: 'Dakar',
  quartier: 'Médina',
  telephone: '77 123 45 67',
};
const now = new Date('2026-12-15');

describe('formatPrix', () => {
  it.each([
    ['185000', '185 000'],
    ['1500000', '1 500 000'],
    ['900', '900'],
    ['00450', '450'],
    ['', ''],
  ])('%s → « %s »', (input, out) => expect(formatPrix(input)).toBe(out));
});

describe('validateStep', () => {
  it('accepte une annonce complète', () => {
    [0, 1, 2].forEach((s) => expect(validateStep(s, valid, 1, now)).toEqual({}));
    expect(firstInvalidStep(valid, 1)).toBe(-1);
  });

  it('étape 1 : champs obligatoires du CDC', () => {
    expect(validateStep(0, EMPTY_FORM, 0, now)).toEqual({
      titre: 'Le titre est obligatoire',
      categorieId: 'Choisissez une catégorie',
      etat: 'Indiquez l’état du produit',
      description: 'La description est obligatoire',
    });
  });

  it('étape 1 : longueurs et année', () => {
    const e = validateStep(0, { ...valid, titre: 'PC', description: 'trop court', anneeAchat: '2030' }, 1, now);
    expect(e.titre).toMatch(/au moins 5/);
    expect(e.description).toBe('Encore 70 caractères minimum (80 au total)');
    expect(e.anneeAchat).toBe('Année entre 1990 et 2026');
    expect(validateStep(0, { ...valid, titre: 'x'.repeat(81) }, 1, now).titre).toMatch(/80/);
    expect(validateStep(0, { ...valid, description: 'x'.repeat(4001) }, 1, now).description).toMatch(/4000/);
    expect(validateStep(0, { ...valid, anneeAchat: '2024' }, 1, now)).toEqual({});
  });

  it('étape 2 : au moins une photo, six au plus', () => {
    expect(validateStep(1, valid, 0, now).photos).toBe('Ajoutez au moins une photo');
    expect(validateStep(1, valid, 7, now).photos).toBe('6 photos maximum');
  });

  it('étape 3 : prix, lieu et téléphones', () => {
    expect(validateStep(2, EMPTY_FORM, 1, now)).toEqual({
      prix: 'Le prix est obligatoire',
      ville: 'Choisissez une ville',
      quartier: 'Le quartier est obligatoire',
      telephone: 'Le numéro de téléphone est obligatoire',
    });
    const e = validateStep(2, { ...valid, prix: '50', telephone: '79 123 45 67', whatsapp: '12' }, 1, now);
    expect(e.prix).toBe('Le prix doit être d’au moins 100 FCFA');
    expect(e.telephone).toMatch(/Numéro sénégalais invalide/);
    expect(e.whatsapp).toMatch(/Numéro sénégalais invalide/);
    expect(validateStep(2, { ...valid, prix: '200000000' }, 1, now).prix).toMatch(/100 000 000/);
    expect(validateStep(2, { ...valid, quartier: 'x'.repeat(81) }, 1, now).quartier).toMatch(/80/);
  });

  it('firstInvalidStep renvoie la première étape incomplète', () => {
    expect(firstInvalidStep({ ...valid, prix: '' }, 1)).toBe(2);
    expect(firstInvalidStep(valid, 0)).toBe(1);
    expect(firstInvalidStep({ ...valid, titre: '' }, 0)).toBe(0);
  });
});
