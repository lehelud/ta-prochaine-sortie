"""Tourisme Bretagne (CRT) : agenda paginé, une balise <article> par événement."""

from __future__ import annotations

import re

from selectolax.lexbor import LexborHTMLParser as HTMLParser

from commun import Event, Site, cartes, lire_dates, lire_heure, textes

NOM = "Tourisme Bretagne"
BASE = "https://www.tourismebretagne.com"
CHEMIN = "/preparer-mon-sejour/agenda/"
MOTIF = re.compile(r"/preparer-mon-sejour/agenda/[^/?]+-fr-\d+/?$")
MAX_PAGES = 60


def lire_liste(doc: HTMLParser) -> list[Event]:
    evs = []
    for url, bloc in cartes(doc, MOTIF, BASE):
        t = textes(bloc)  # ordre de la page : date, titre, catégorie, résumé, commune
        i = next((k for k, x in enumerate(t) if re.match(r"(Du|Le|Les|Jusqu)\b", x) and lire_dates(x)), None)
        if i is None or len(t) < i + 4:
            continue
        dates = lire_dates(t[i])
        assert dates
        if dates[1] and t[i].startswith("Le "):
            dates = (dates[0], None)
        evs.append(Event(key=f"{NOM}|{url.rstrip('/').rsplit('-', 1)[-1]}|{dates[0]}", url=url, titre=t[i + 1], date_debut=dates[0], date_fin=dates[1], heure=lire_heure(t[i].split(" à ")[-1]) if " à " in t[i] else None, categorie_source=t[i + 2], ville=t[-1]))
    return evs


def collecter(etat: dict) -> tuple[list[Event], dict]:
    site = Site(BASE)
    evs: dict[str, Event] = {}
    for n in range(1, MAX_PAGES + 1):
        neufs = [e for e in lire_liste(site.page(CHEMIN if n == 1 else f"{CHEMIN}?listpage={n}")) if e.key not in evs]
        evs.update({e.key: e for e in neufs})
        if not neufs:
            break
    return list(evs.values()), {}
