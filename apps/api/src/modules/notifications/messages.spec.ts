import { AnnonceModeree } from '../../common/events/domain-events';
import { emailModeration, lienAnnonce, longueurGsm, SMS_MAX, smsModeration, tronquer, versGsm } from './messages';

const SITE = 'https://secondtech.sn';
const ID = '3f9a2c10-1d2a-4b6f-9c0d-123456789abc';
const e = (o: Partial<AnnonceModeree> = {}): AnnonceModeree => ({
  annonceId: ID,
  titre: 'HP EliteBook 840 G6 – i5, 16 Go, SSD 512',
  decision: 'VALIDEE',
  vendeur: { id: 'v', prenom: 'Moussa', telephone: '771234567', email: 'moussa@exemple.sn' },
  ...o,
});
const toutGsm = (s: string) => versGsm(s) === s;

describe('alphabet GSM (1 SMS = 160 caractères)', () => {
  it('remplace la ponctuation française et retire les accents absents de l’alphabet', () => {
    expect(versGsm('« Écran » l’été… – ça côûte')).toBe('"Écran" l\'été... - ca coute');
    expect(versGsm('Prix incohérent : trop bas, à revoir')).toBe('Prix incohérent : trop bas, à revoir'); // é, à : GSM
    expect(versGsm('Clé USB 💾')).toBe('Clé USB ?');
    expect(versGsm('  deux   espaces\n')).toBe('deux espaces');
  });

  it('compte les caractères étendus pour 2', () => {
    expect(longueurGsm('abc')).toBe(3);
    expect(longueurGsm('10 €')).toBe(5);
    expect(longueurGsm('[x]')).toBe(5);
  });

  it('tronque avec « ... »', () => {
    expect(tronquer('court', 40)).toBe('court');
    expect(tronquer('x'.repeat(50), 40)).toBe(`${'x'.repeat(37)}...`);
  });
});

describe('SMS de modération (US-21)', () => {
  it('validée : titre (40 max), lien court vers la fiche, 1 seul SMS', () => {
    const sms = smsModeration(e(), SITE);
    expect(sms).toBe(
      `SecondTech Sn : votre annonce "HP EliteBook 840 G6 - i5, 16 Go, SSD 512" est en ligne. ${SITE}/annonce/${ID}`,
    );
    expect(smsModeration(e({ titre: 'Lenovo ThinkPad '.repeat(4) }), SITE)).toContain(
      '"Lenovo ThinkPad Lenovo ThinkPad Lenov..."',
    );
    expect(longueurGsm(sms)).toBeLessThanOrEqual(SMS_MAX);
    expect(toutGsm(sms)).toBe(true);
    expect(lienAnnonce(SITE, ID)).toBe(`${SITE}/annonce/${ID}`);
  });

  it('rejetée : motif inclus, invitation à modifier, 1 seul SMS', () => {
    const sms = smsModeration(e({ decision: 'REJETEE', titre: 'Souris', motif: 'Photos floues ou absentes.' }), SITE);
    expect(sms).toBe(
      'SecondTech Sn : votre annonce "Souris" a été refusée. Motif : Photos floues ou absentes. Modifiez-la depuis votre espace vendeur.',
    );
    expect(toutGsm(sms)).toBe(true);
  });

  it('motif long ou titre long : raccourcis pour rester à 160 caractères, jamais d’Unicode', () => {
    const sms = smsModeration(
      e({
        decision: 'REJETEE',
        titre: 'Écran « Samsung » 24’’ incurvé – état impeccable, très peu servi',
        motif: `Photos floues ou absentes : ${'la photo principale est floue et coupée, '.repeat(6)}`,
      }),
      SITE,
    );
    expect(longueurGsm(sms)).toBeLessThanOrEqual(SMS_MAX);
    expect(toutGsm(sms)).toBe(true);
    expect(sms).toContain('Motif : Photos floues ou absentes : la photo');
    expect(sms).toMatch(/Modifiez-la depuis votre espace vendeur\.$/);
    // Domaine long : le titre rétrécit pour garder le lien entier.
    const long = smsModeration(e(), 'https://www.secondtech-senegal-marketplace.com');
    expect(longueurGsm(long)).toBeLessThanOrEqual(SMS_MAX);
    expect(long).toContain(`/annonce/${ID}`);
  });
});

describe('email de modération (US-21)', () => {
  it('validée : « Bonjour Moussa, », titre complet, lien vers la fiche', () => {
    const m = emailModeration(e(), SITE)!;
    expect(m.to).toBe('moussa@exemple.sn');
    expect(m.sujet).toBe('Votre annonce est en ligne : HP EliteBook 840 G6 – i5, 16 Go, SSD 512');
    expect(m.texte).toMatch(/^Bonjour Moussa,\n/);
    expect(m.texte).toContain(`Voir mon annonce : ${SITE}/annonce/${ID}`);
    expect(m.html).toContain(`href="${SITE}/annonce/${ID}"`);
  });

  it('rejetée : motif complet et lien vers l’espace vendeur ; contenu échappé dans le HTML', () => {
    const m = emailModeration(
      e({ decision: 'REJETEE', titre: 'PC <portable>', motif: 'Prix incohérent : 5 000 & plus' }),
      SITE,
    )!;
    expect(m.sujet).toBe('Votre annonce a été refusée : PC <portable>');
    expect(m.texte).toContain('Motif : Prix incohérent : 5 000 & plus');
    expect(m.texte).toContain(`Modifier mon annonce : ${SITE}/vendeur`);
    expect(m.html).toContain('PC &lt;portable&gt;');
    expect(m.html).toContain('5 000 &amp; plus');
  });

  it('pas d’email renseigné → pas d’email', () => {
    expect(
      emailModeration(e({ vendeur: { id: 'v', prenom: 'M', telephone: '771234567', email: null } }), SITE),
    ).toBeNull();
  });
});
