"""Genre musical des concerts « non précisé », cherché par nom d'artiste dans MusicBrainz (base ouverte, 1 requête par seconde)."""

from __future__ import annotations

import re
import time

import httpx

from commun import USER_AGENT, canon, log, propre, sans_accents

API = "https://musicbrainz.org/ws/2/artist"
MAX = 300
BUDGET_S = 600  # en parallèle de Fest.fr, qui dure autant ; le reste attendra le prochain passage
PAS_UN_ARTISTE = re.compile(r"\b(concerts?|noel|festival|soiree|fetes?|musique|musiques|musical|chorale|choeur|orchestre|ensemble|bal|animations?|apero|session|scene ouverte|karaoke|ecole|conservatoire|spectacle|eglise|chapelle|gala|tremplin)\b")


def nom_artiste(titre: str) -> str | None:
    """« Concert - Léon Phal + guest » -> « Léon Phal » ; None si le titre ne ressemble pas à un nom."""
    t = propre(re.sub(r"[\[(].*?[\])]", " ", titre))
    t = re.sub(r"^(?:concerts?|soirée concert|musique|complet)\s*(?:[-–:|]|de\b|du\b|avec\b)\s*", "", t, flags=re.I)
    t = re.split(r"\s+[-–|+/]\s+|\s*\+\s*|\s+en concert|\s+: ", t, flags=re.I)[0].strip(" .\"'«»")
    if not 3 <= len(t) <= 45 or len(t.split()) > 5 or PAS_UN_ARTISTE.search(sans_accents(t)):
        return None
    return t


def choisir(nom: str, reponse: dict) -> str:
    """Étiquettes les plus votées de l'artiste portant exactement ce nom."""
    exacts = [a for a in reponse.get("artists", []) if canon(a.get("name", "")) == canon(nom)]
    notes = [sorted(((t["count"], t["name"]) for t in a.get("tags") or [] if t.get("count", 0) > 0), reverse=True) for a in exacts]
    # plusieurs homonymes : on garde le plus étiqueté, de loin le plus probable
    meilleur = max(notes, key=lambda n: sum(c for c, _ in n), default=[])
    return ", ".join(n for _, n in meilleur[:3])


def chercher(url_events: str, vus: dict[str, str]) -> dict[str, str]:
    """Renvoie {titre: étiquettes} pour les concerts de l'appli sans genre. `vus` garde les réponses, vides comprises."""
    r = httpx.get(url_events, params={"t": int(time.time())}, headers={"User-Agent": USER_AGENT}, timeout=60)
    r.raise_for_status()
    titres = {e["titre"]: n for e in r.json()["events"] if "musique" in e["rubriques"] and e["sous"] == ["actuelles"] and (n := nom_artiste(e["titre"]))}
    a_faire = [n for n in dict.fromkeys(titres.values()) if n not in vus]
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=20) as http:
        debut, echecs, cherches = time.monotonic(), 0, 0
        for n in a_faire[:MAX]:
            if time.monotonic() - debut > BUDGET_S or echecs >= 20:
                break
            time.sleep(1.1)
            try:
                q = n.replace('"', "")
                rep = http.get(API, params={"query": f'artist:"{q}"', "fmt": "json", "limit": 10})
                if rep.status_code == 503:  # trop de demandes : on lève le pied
                    echecs += 1
                    time.sleep(min(int(rep.headers.get("Retry-After", "5") or 5), 30))
                    continue
                rep.raise_for_status()
                vus[n] = choisir(n, rep.json())
                echecs, cherches = 0, cherches + 1
            except (httpx.HTTPError, ValueError) as exc:
                echecs += 1
                log.warning("MusicBrainz %s : %s", n, type(exc).__name__)
    trouves = {t: vus[n] for t, n in titres.items() if vus.get(n)}
    log.info("Genres : %d concerts sans genre, %d artistes cherchés, %d genres trouvés", len(titres), cherches, len(trouves))
    return trouves
