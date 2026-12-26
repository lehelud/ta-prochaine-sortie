"""Séances des cinémas indépendants : données ouvertes du SCARE (Licence Ouverte 2.0), mises à jour chaque jour.

https://www.data.gouv.fr/datasets/programmation-des-cinemas-independants/
API publiée pour la réutilisation : une centaine de cinémas en France, on ne garde que nos 5 départements.
"""

from __future__ import annotations

import time
from datetime import datetime
from html import unescape
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

import httpx

from commun import USER_AGENT, Event, canon, joli, log, position, propre

NOM = "Cinémas indépendants"
BASE = "https://datacinesindes.fr/data-fair/api/v1/datasets/"
API = f"{BASE}programmation-cinemas/lines"
DEPS = {"22", "29", "35", "44", "56"}
PARIS = ZoneInfo("Europe/Paris")
TAILLE = 1000
PARAMS = {
    "size": TAILLE,
    "select": "filmtitle,showstart,showurl,cineid,cinenom,cineadresse,cinecp,cineville,_geopoint",
    "qs": "cinecp:(" + " OR ".join(f"{d}*" for d in sorted(DEPS)) + ")",
}
MAX_PAGES = 100
INDISPENSABLES = ("filmtitle", "showstart", "cinenom", "cinecp")


def _debut(brut: str) -> datetime:
    """Heure de Paris ; sans fuseau indiqué, l'heure est déjà locale."""
    d = datetime.fromisoformat(brut.strip().replace("Z", "+00:00"))
    return d.astimezone(PARIS) if d.tzinfo else d.replace(tzinfo=PARIS)


def _geo(x: dict) -> tuple[float, float] | None:
    try:
        lat, lon = (float(v) for v in str(x.get("geopoint") or "").split(","))
    except ValueError:
        return None
    return (lat, lon) if 46 < lat < 49.5 and -6 < lon < 0 else None


def aplatir(ligne: dict) -> dict:
    """« film.title », « film_title » et « filmtitle » désignent le même champ."""
    return {canon(k): v for k, v in ligne.items() if v not in (None, "")}


def convertir(ligne: dict) -> Event | None:
    """Une ligne = une séance ; None si elle est hors zone, passée ou incomplète."""
    x = aplatir(ligne)
    cp = str(x.get("cinecp") or "").strip()
    titre, cinema = joli(unescape(str(x.get("filmtitle") or ""))), propre(unescape(str(x.get("cinenom") or "")))
    # un code postal lu comme un nombre perdrait son zéro (01000 -> 1000) : 5 chiffres exigés
    if len(cp) != 5 or cp[:2] not in DEPS or not titre or not cinema:
        return None
    try:
        d = _debut(str(x["showstart"]))
    except (KeyError, ValueError):
        return None
    if d < datetime.now(PARIS):
        return None
    url = str(x.get("showurl") or "")
    geo = _geo(x)
    return Event(
        # pas l'identifiant de séance : s'il changeait d'un jour à l'autre, les favoris seraient perdus
        key=f"{NOM}|{x.get('cineid') or canon(cinema)}|{canon(titre)}|{d:%Y-%m-%dT%H:%M}",
        # sans lien de réservation, une recherche mène au site du cinéma
        url=url if url.startswith(("http://", "https://")) else "https://www.google.com/search?" + urlencode({"q": f"{cinema} {x.get('cineville') or ''} {titre} séances"}),
        titre=titre,
        date_debut=d.date().isoformat(),
        heure=f"{d:%H:%M}",
        lieu=joli(cinema),
        ville=propre(str(x.get("cineville") or "")) or None,
        departement=cp[:2],
        lat=geo[0] if geo else None,
        lon=geo[1] if geo else None,
        precis=geo is not None,
        categorie_source="Séance de cinéma",
    )


def situer(evs: list[Event], adresses: dict[str, str], cache: dict) -> None:
    """Place chaque cinéma à son adresse, cherchée une seule fois puis gardée dans l'état."""
    for e in evs:
        adresse = adresses.get(e.key)
        if e.precis or not adresse:
            continue
        if adresse not in cache:
            try:
                cache[adresse] = position(adresse)
            except httpx.HTTPError as exc:  # facultatif : l'appli placera le cinéma au centre de sa commune
                log.warning("%s : adresse non cherchée (%s)", NOM, type(exc).__name__)
                continue
        if p := cache[adresse]:
            e.lat, e.lon, e.precis = p[0], p[1], True


def collecter(etat: dict, transport: httpx.BaseTransport | None = None) -> tuple[list[Event], dict]:
    evs: dict[str, Event] = {}
    adresses: dict[str, str] = {}
    lues = 0
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=60, transport=transport) as http:
        url: str | None = str(httpx.URL(API, params=PARAMS))
        for _ in range(MAX_PAGES):
            r = http.get(url)
            r.raise_for_status()
            d = r.json()
            lignes = d.get("results") or []
            if lignes and not lues:
                presents = {canon(k) for ligne in lignes for k in ligne}
                if manquants := [c for c in INDISPENSABLES if c not in presents]:
                    raise RuntimeError(f"champs absents : {', '.join(manquants)} ; reçus : {', '.join(sorted(presents))}")
            lues += len(lignes)
            for ligne in lignes:
                if e := convertir(ligne):
                    evs[e.key] = e
                    x = aplatir(ligne)
                    if x.get("cineadresse"):
                        adresses[e.key] = propre(f"{x['cineadresse']} {x['cinecp']} {x.get('cineville') or ''}")
            url = d.get("next")
            if not url or not lignes:
                break
            if not url.startswith(BASE):  # l'API y remplace le nom du jeu par son identifiant
                raise RuntimeError("page suivante hors de l'API")
            time.sleep(0.5)
        else:
            log.warning("%s : arrêt après %d pages, la suite n'est pas lue", NOM, MAX_PAGES)
    resultat = list(evs.values())
    situer(resultat, adresses, etat.setdefault("adresses", {}))
    log.info("%s : %d séances lues, %d gardées, %d cinémas : %s", NOM, lues, len(evs), len({e.lieu for e in resultat}), ", ".join(sorted({f"{e.lieu} ({e.ville})" for e in resultat})))
    return resultat, {}
