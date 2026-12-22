"""Tourisme Bretagne (CRT) : agenda paginé, une balise <article> par événement."""

from __future__ import annotations

import re

import httpx
from selectolax.lexbor import LexborHTMLParser as HTMLParser

from commun import Event, Site, cartes, lire_dates, lire_heure, log, sans_accents, textes

NOM = "Tourisme Bretagne"
BASE = "https://www.tourismebretagne.com"
CHEMIN = "/preparer-mon-sejour/agenda/"
MOTIF = re.compile(r"/preparer-mon-sejour/agenda/[^/?]+-fr-\d+/?$")
MORCEAU = re.compile(
    r"(?:du|le|les|au|a|et|jusqu'au|des le|a partir du|\d{1,2}(?:er)?|20\d\d|\d{1,2}[:h]\d{0,2}|(?:lun|mar|mer|jeu|ven|sam|dim)[a-z]*\.?"
    r"|janv[a-z]*\.?|fev[a-z]*\.?|mars|avr[a-z]*\.?|mai|juin|juil[a-z]*\.?|aout|sept[a-z]*\.?|oct[a-z]*\.?|nov[a-z]*\.?|dec[a-z]*\.?|[\s-])+",
    re.I,
)
MAX_PAGES = 60


def lire_liste(doc: HTMLParser) -> list[Event]:
    evs = []
    for url, bloc in cartes(doc, MOTIF, BASE):
        t = textes(bloc)  # ordre : morceaux de la date (« Du », « 12 », « Octobre »…), titre, catégorie, résumé, commune
        i = next((k for k, x in enumerate(t) if not MORCEAU.fullmatch(sans_accents(x))), len(t))
        ligne = " ".join(t[:i])
        dates = lire_dates(ligne)
        if not dates or len(t) < i + 3:
            continue
        evs.append(
            Event(
                key=f"{NOM}|{url.rstrip('/').rsplit('-', 1)[-1]}|{dates[0]}",
                url=url,
                titre=t[i],
                date_debut=dates[0],
                date_fin=dates[1],
                heure=lire_heure(ligne.split(" à ")[-1]) if " à " in ligne else None,
                categorie_source=t[i + 1],
                description=t[i + 2] if len(t) > i + 3 else None,
                ville=t[-1],
            )
        )
    return evs


def collecter(etat: dict) -> tuple[list[Event], dict]:
    site = Site(BASE)
    evs: dict[str, Event] = {}
    for n in range(1, MAX_PAGES + 1):
        try:
            lus = lire_liste(site.page(CHEMIN if n == 1 else f"{CHEMIN}?listpage={n}"))
        except httpx.HTTPStatusError as exc:
            if n > 1 and exc.response.status_code == 404:  # après la dernière page
                break
            if not evs:
                raise
            log.warning("%s : arrêt page %d (%s), on garde les pages déjà lues", NOM, n, exc)
            break
        evs.update({e.key: e for e in lus if e.key not in evs})
    return list(evs.values()), {}
