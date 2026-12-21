# Recherche par mot-clé : réglage du seuil (US-12)

## Fonctionnement

`GET /annonces?q=…` découpe la recherche en mots (6 au plus). **Chaque mot** doit être trouvé dans l'annonce :

1. **tel quel** dans le titre ou la description, sans majuscules ni accents (`immutable_unaccent`, `LIKE '%mot%'`, index `idx_annonces_recherche`) ;
2. **ou**, pour les mots de 4 lettres et plus, **malgré une faute** dans le titre : `strict_word_similarity(mot, titre) ≥ 0,40` (pg_trgm, opérateur `<<%`, index `idx_annonces_trgm`).

Les mots de moins de 4 lettres (« hp », « 12 », « m3 ») ne sont cherchés que tels quels, pour éviter le bruit. Les annonces où les mots sont trouvés tels quels passent avant celles trouvées grâce à la tolérance aux fautes, puis les plus récentes d'abord. Le code se trouve dans `apps/api/src/modules/annonces/recherche.ts`.

## Jeu d'essai et choix du seuil

- **Corpus** : 40 titres réalistes (téléphones, ordinateurs, imprimantes, accessoires…).
- **Recherches** : 60, dont des fautes courantes (`iphon`, `elitbook`, `techno`, `xiomi`, `imprimente`, `sourie`…) et des recherches qui ne doivent rien trouver (`macbook m3 ziguinchor`, `playstation`, `telephone`…).
- **Script** : `docs/recherche-seuil.py`.

| Fonction | Seuil | Trouvés | Hors sujet | Commentaire |
|---|---|---|---|---|
| word_similarity | 0,35 | 77/78 | 9 | trop de bruit |
| word_similarity | 0,40 | 77/78 | 6 | « telephone » → iPhone, « pixel » → Pixma, « routeur » → AirPods |
| word_similarity | 0,45 (valeur de la carte) | 73/78 | 2 | **perd « techno » → Tecno et « xiomi » → Xiaomi** |
| word_similarity | 0,50 | 72/78 | 0 | perd aussi « lenvo » |
| strict_word_similarity | 0,35 | 77/78 | 1 | |
| **strict_word_similarity** | **0,40** | **77/78** | **0** | **retenu** |
| strict_word_similarity | 0,45 | 72/78 | 0 | perd Tecno, Xiaomi, Lenovo |

`strict_word_similarity` compare des mots entiers : « telephone » ne ressemble plus à « iphone ». La seule faute non retrouvée est « rooter » pour « routeur », trop éloignée.

## Jeu d'essai de la carte (tests e2e `test/catalogue.e2e-spec.ts`)

| Recherche | Résultat |
|---|---|
| `iphon` | iPhone 12 et iPhone 11 |
| `Iphone` | iPhone 12 et iPhone 11 |
| `IPHONE 12` | iPhone 12 seulement |
| `telephone`, `TÉLÉPHONE` | l'imprimante dont la description contient « téléphone » (pas les iPhone) |
| `macbook m3 ziguinchor` | aucun résultat → écran « Aucune annonce ne correspond à votre recherche » |
| `elitbook`, `elitebok` | HP EliteBook |
| `techno` | Tecno Camon |
| `xiomi` | Xiaomi Redmi |
| `imprimente epson` | Imprimante Epson |
| `m3` (court) | rien : pas d'approximation sous 4 lettres |

## Index utilisés (`EXPLAIN ANALYZE`, 50 000 annonces)

Plan obtenu : `BitmapOr` de `Bitmap Index Scan on idx_annonces_recherche` (mot tel quel) et `Bitmap Index Scan on idx_annonces_trgm` (`%>>`, mot approché).

| Recherche | Résultats | Temps |
|---|---|---|
| `thinkpd` | 2 500 | 61 ms (213 ms sans index) |
| `lenvo t480` | 2 500 | 91 ms |
| `iphone 12` | 2 899 | 67 ms |
| `xiomi` | 2 500 | 48 ms |
| `macbook m3 ziguinchor` | 0 | 0,1 ms |

Le seuil est appliqué par transaction : `set_config('pg_trgm.strict_word_similarity_threshold', '0.4', true)`.
