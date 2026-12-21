"""Fest.fr : gros volume et robots.txt qui demande 20 s entre deux pages. On lit donc un morceau à chaque passage,
en reprenant là où le précédent s'est arrêté. L'appli garde ces événements 10 jours."""

from __future__ import annotations

import re

from selectolax.lexbor import LexborHTMLParser as HTMLParser
from selectolax.lexbor import LexborNode as Node

from commun import (
    Event,
    Site,
    cartes,
    joli,
    lire_dates,
    lire_heure,
    lire_prix,
    lire_statut,
    log,
    propre,
)

NOM = "Fest.fr"
BASE = "https://www.fest.fr"
MOTIF = re.compile(r"fest\.fr/[^/]+-(\d{5,})\.html$")
DEPARTEMENTS = {"ille-et-vilaine": "35", "finistere": "29", "morbihan": "56", "cotes-d-armor": "22", "loire-atlantique": "44"}
CATEGORIES = {
    "fest-noz-et-fest-deiz": "Fest-Noz et Fest-Deiz",
    "concerts-et-musique": "Concerts et musique",
    "spectacles-et-theatre": "Spectacles et théâtre",
    "expositions-visites-et-decouvertes": "Expositions, visites et découvertes",
    "cirques": "Cirques",
    "clubbing-et-soirees-dj": "Clubbing et soirées DJ",
    "conferences-forums-et-debats": "Conférences, forums et débats",
    "fetes-et-animations": "Fêtes et animations",
}
LISTES = [(d, c) for c in CATEGORIES for d in DEPARTEMENTS]
BUDGET_PAGES = 30
PAR_PAGE = 20


def lire_liste(doc: HTMLParser, dep: str, categorie: str) -> list[Event]:
    evs = []
    for url, bloc in cartes(doc, MOTIF, BASE):
        m = MOTIF.search(url)

        def champ(nom: str, bloc: Node = bloc) -> str:
            n = bloc.css_first(f'[itemprop="{nom}"]')
            return propre(n.text(separator=" ")) if n else ""

        titre, ligne = champ("name"), champ("startDate")
        dates = lire_dates(ligne)
        if not m or not titre or not dates:
            continue
        resume = bloc.css_first(".ptDescription")
        texte = propre(resume.text()) if resume else ""
        evs.append(
            Event(
                key=f"{NOM}|{m[1]}|{dates[0]}",
                url=url,
                titre=joli(titre),
                date_debut=dates[0],
                date_fin=dates[1],
                heure=lire_heure(ligne.split(" à ")[-1]) if " à " in ligne else None,
                ville=champ("addressLocality") or None,
                departement=DEPARTEMENTS[dep],
                categorie_source=champ("category") or categorie,
                description=texte[:300],
                prix=lire_prix(texte),
                statut=lire_statut(titre),
            )
        )
    return evs


def collecter(etat: dict) -> tuple[list[Event], dict]:
    site = Site(BASE, pause=20)
    c = etat.setdefault("festfr", {"liste": 0, "page": 0, "tours": 0})
    premier_tour = c["tours"] == 0
    evs: dict[str, Event] = {}
    for _ in range(BUDGET_PAGES):
        dep, cat = LISTES[c["liste"] % len(LISTES)]
        suffixe = f"?start={c['page'] * PAR_PAGE}" if c["page"] else ""
        try:
            lus = lire_liste(site.page(f"/agenda/{dep}/{cat}{suffixe}"), dep, CATEGORIES[cat])
        except Exception as exc:
            log.warning("%s %s/%s : %s", NOM, dep, cat, str(exc)[:120])
            lus = []
        neufs = [e for e in lus if e.key not in evs]
        evs.update({e.key: e for e in neufs})
        if len(lus) >= PAR_PAGE // 2 and neufs:
            c["page"] += 1
        else:  # liste terminée : on passe à la suivante
            c["page"] = 0
            c["liste"] += 1
            if c["liste"] >= len(LISTES):
                c["liste"] = 0
                c["tours"] += 1
    # tant que le premier tour n'est pas fini, tout est « nouveau » pour nous sans l'être vraiment : arrivée silencieuse
    return list(evs.values()), {"amorcage": premier_tour}
