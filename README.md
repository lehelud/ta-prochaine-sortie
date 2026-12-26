# Ta prochaine sortie

Concerts, spectacles, expositions et fest-noz en Bretagne (22, 29, 35, 44, 56). PWA Next.js sur Vercel, jumelle de « Ta prochaine course ».

```
Vercel, 1 fois par jour                    GitHub Actions, toutes les 6 h
/api/cron : export DATAtourisme     collecte/ : salles de Rennes, Tourisme Rennes et Bretagne,
+ rappels de la veille                          Fest.fr, cinémas indépendants, OpenAgenda (si clé), MusicBrainz
            └──────────────┬──────────────────────────┘ POST /api/ingest (jeton OIDC GitHub)
        classement → géocodage → dédoublonnage → alertes push → Blob privé → /api/events
```

## Régler sans coder
- `data/taxonomie.json` : rubriques, couleurs, correspondance des libellés, mots-clés. Le classement est refait en entier à chaque relevé.
- `collecte/veille_sorties.py`, dictionnaire `SOURCES` : retirer une source.

- `data/stade_rennais.json` : corriger la date d'un match, saisir une date de vente ou d'ouverture des places PMR.

## Développer
```bash
npm install && npm run dev && npm test          # l'appli écrit dans .data/ en local
cd collecte && uv sync && uv run pytest         # la collecte
uv run python veille_sorties.py --essai -s Spectable   # essai réel, rien n'est envoyé
```
Sans uv : `pip install httpx selectolax` (ou `uv export --no-dev > requirements.txt` pour un index interne).

## Variables
| Où | Nom | Rôle |
|---|---|---|
| Vercel | `BLOB_READ_WRITE_TOKEN` | créée par le stockage Blob relié au projet |
| Vercel (facultatif) | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | sinon générées une fois et gardées dans le Blob privé |
| Vercel (facultatif) | `ALLOWED_REPO` | dépôt autorisé à envoyer, `lehelud/ta-prochaine-sortie` par défaut |
| GitHub, secret (facultatif) | `OPENAGENDA_KEY` | active la source OpenAgenda |

## Règles de collecte
robots.txt est lu à chaque passage (jokers et délais compris), une seule page à la fois par site, robot identifiable. L'appli n'enregistre que des faits (titre, date, lieu, prix, statut) et renvoie vers la page d'origine.

Les séances des cinémas indépendants viennent de l'API ouverte du SCARE (data.gouv.fr, Licence Ouverte 2.0). Elles ont leur rubrique, `seance`, masquée par défaut : bouton « Séances ciné » pour ne voir qu'elles, ou case dans « Types » pour les mêler au reste.

Infoconcert et Spectable renvoient « 403 » au robot : leurs lecteurs existent (`REFUSENT` dans `veille_sorties.py`) mais restent désactivés sans leur accord.
