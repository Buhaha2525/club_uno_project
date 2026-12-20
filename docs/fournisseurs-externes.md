# Fournisseurs externes — SMS, photos, emails (carte T-04)

Relevé des tarifs publics du **16 décembre 2026**. Les prix bougent : vérifiez-les sur les pages des fournisseurs avant de payer.
Conversion indicative : **1 $ ≈ 600 FCFA**.

Hypothèse de volume mensuel (carte T-04) : 1 000 inscriptions + 1 000 notifications de modération, plus environ 10 % de renvois de code, soit **≈ 2 200 SMS par mois**.

## 1. SMS (codes de vérification et notifications)

| | Orange « SMS Senegal » | Infobip | Twilio |
| --- | --- | --- | --- |
| Prix par SMS | 12 F (forfait 1 000) · 10 F (forfait 5 000) · **4 F** (forfait 20 000) | Sur devis ; ordre de grandeur publié par des comparateurs ≈ 0,24 $ (≈ 145 F), à confirmer | **0,5506 $** (≈ 330 F) |
| Coût estimé / mois (2 200 SMS) | **≈ 22 000 F** (forfait 5 000 à 50 000 F) ou **≈ 8 800 F** (forfait 20 000 à 80 000 F) | ≈ 320 000 F (à confirmer par devis) | ≈ 730 000 F |
| Nom d'expéditeur « SecondTech » | Gratuit, sur demande via le formulaire Orange | Expéditeur alphanumérique | Expéditeur alphanumérique **enregistré obligatoire** vers Orange et Expresso depuis le 8 sept. 2026 |
| Paiement | Crédit ou Orange Money, carte SIM Orange | Carte / facture | Carte bancaire (USD) |
| Limites | 5 SMS/s ; achats plafonnés à 100 000 F/jour/SIM ; forfaits 5 000+ sans date d'expiration | — | — |
| Déjà branché dans le code | Oui (`SMS_PROVIDER=orange`) | Oui (`infobip`) | Oui (`twilio`) |
| À vérifier en test | Réception sur Yas/Free (76) et Expresso (70), pas seulement Orange | Délai et expéditeur affiché | Délai et expéditeur affiché |

Autre piste locale non branchée : **LAfricaMobile** (agrégateur sénégalais, API « LAMPUSH »), environ 11–12 F/SMS selon des offres de 2022. À interroger si Orange ne livre pas bien les autres opérateurs.

**Recommandation** : **Orange SMS Senegal** en fournisseur principal (de 30 à 80 fois moins cher, opérateur local, nom d'expéditeur gratuit). Garder **Infobip** en secours, à activer seulement si les tests montrent des SMS perdus ou lents vers Yas/Free ou Expresso. Twilio est écarté pour son prix.

### Protocole de test (critère « fournisseur testé sur un +221 »)

1. Mettre les identifiants du fournisseur dans votre `.env` local (jamais dans Git).
2. Pour un numéro de **chaque opérateur** (77/78 Orange, 76 Yas/Free, 70 Expresso), lancer :
   `npm run sms:test -w apps/api -- 77 123 45 67`
3. Noter dans le tableau : heure d'envoi affichée par le script, heure de réception, expéditeur affiché.
4. Puis parcours réel : `SMS_PROVIDER=orange`, s'inscrire sur `/inscription` avec son numéro → le code doit arriver **en moins de 30 s**.

| Fournisseur | Opérateur | Reçu ? | Délai | Expéditeur affiché | Testeur |
| --- | --- | --- | --- | --- | --- |
| Orange | Orange (77) | | | | |
| Orange | Yas/Free (76) | | | | |
| Orange | Expresso (70) | | | | |
| Infobip | Orange (77) | | | | |
| Infobip | Yas/Free (76) | | | | |

## 2. Photos — Cloudinary

- Offre gratuite : **25 crédits par mois** (fenêtre glissante de 30 jours), à répartir entre stockage, bande passante et transformations ; jusqu'à 3 utilisateurs, sans carte bancaire.
- Suffisant au lancement : les photos sont compressées dans le navigateur avant l'envoi (WEBP, 1 600 px max, US-07).
- À noter dans le gestionnaire de mots de passe : `cloud name`, `API key`, `API secret` → variables `CLOUDINARY_*`.

## 3. Emails transactionnels

SendGrid (cité par la carte) **n'a plus d'offre gratuite** depuis mai 2025 : essai de 60 jours, puis à partir de 19,95 $/mois.

| | Brevo | Resend | SendGrid |
| --- | --- | --- | --- |
| Gratuit | **300 emails/jour** (≈ 9 000/mois), sans limite dans le temps | 3 000/mois, 100/jour max | Essai 60 jours seulement |
| Payant | Starter dès 9 $/mois (sans plafond quotidien) | Pro 20 $/mois (50 000) | Dès 19,95 $/mois |
| Remarque | Logo « Sent with Brevo » sur l'offre gratuite ; interface en français | Très simple côté développeur | — |

**Recommandation** : **Brevo** (offre gratuite suffisante pour ≈ 1 000 notifications/mois, plafond quotidien confortable).
Avant le premier envoi : vérifier le domaine d'envoi (enregistrements SPF, DKIM et DMARC chez l'hébergeur du nom de domaine).

## 4. Rangement des clés

- Toutes les clés vont dans le **gestionnaire de mots de passe de l'équipe** (coffre « SecondTech — production » et « — dev »).
- Jamais dans Git : `.env` est ignoré, et la CI recherche les secrets à chaque PR.
- Les noms des variables et leur rôle sont dans `.env.example`.

## Sources

- Orange Developer — tarifs SMS Senegal : https://developer.orange.com/apis/sms-sn/pricing
- Twilio — tarifs SMS Sénégal : https://www.twilio.com/fr-fr/sms/pricing/sn · règles d'expéditeur : https://www.twilio.com/guidelines/sn/sms
- Infobip — calculateur : https://www.infobip.com/pricing/sms
- Cloudinary — offres : https://cloudinary.com/documentation/billing_and_plans
- SendGrid — fin de l'offre gratuite : https://www.twilio.com/en-us/changelog/sendgrid-free-plan
- Brevo — limites de l'offre gratuite : https://help.brevo.com/hc/en-us/articles/208580669
- Resend — tarifs : https://resend.com/pricing
