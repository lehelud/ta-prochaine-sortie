"""Destination Rennes : liste paginée (?_paged=N), puis la page de chaque événement, lue une seule fois, pour l'adresse."""

from __future__ import annotations

import re

from selectolax.lexbor import LexborHTMLParser as HTMLParser

from commun import (
    LIBELLES,
    Event,
    Site,
    canon,
    cartes,
    json_ld,
    lire_dates,
    lire_heure,
    lire_prix,
    lire_statut,
    log,
    propre,
    textes,
    titre_de,
)

NOM = "Tourisme Rennes"
BASE = "https://www.tourisme-rennes.com"
MOTIF = re.compile(r"tourisme-rennes\.com/sortir/[a-z0-9%-]+/?$", re.I)
MAX_PAGES = 95
MAX_DETAILS = 150


def lire_liste(doc: HTMLParser) -> list[Event]:
    evs = []
    for url, bloc in cartes(doc, MOTIF, BASE):
        titre = titre_de(bloc, MOTIF, BASE)
        corps = [t for t in textes(bloc) if t != titre]
        dates = lire_dates(" ".join(corps))
        if not titre or not dates:
            continue
        cat = next((t for t in corps if canon(t) in LIBELLES), None)
        texte = " ".join(corps)
        evs.append(Event(key=f"{NOM}|{url}", url=url, titre=titre, date_debut=dates[0], date_fin=dates[1], ville="Rennes", departement="35", categorie_source=cat, prix=lire_prix(texte), statut=lire_statut(texte)))
    return evs


def lire_detail(doc: HTMLParser) -> dict:
    d: dict = {}
    for x in json_ld(doc):
        lieu = x.get("location")
        if isinstance(lieu, dict):
            d["lieu"] = propre(str(lieu.get("name") or "")) or None
    zone = doc.css_first("main") or doc.body
    corps = textes(zone) if zone else []
    tout = "\n".join(corps)
    if m := re.search(r"\b((?:22|29|35|44|56)\d{3})[ ,]+([A-ZÀ-Ý][\w'’ -]{2,40})", tout):
        d["ville"] = propre(re.split(r"\s+(?:Tel|Tél|Voir|France|Site)\b", m[2])[0]).title() if m[2].isupper() else propre(m[2])
        d["departement"] = m[1][:2]
    if m := re.search(r"\bde (\d{1,2}[:h]\d\d) à \d{1,2}[:h]", tout):
        d["heure"] = lire_heure(m[1])
    themes = next((t for t in corps if t.startswith("Art & Culture") or "| Musique" in t), "")
    d["musique"] = "Musique" in themes
    return d


def collecter(etat: dict) -> tuple[list[Event], dict]:
    site = Site(BASE)
    evs: dict[str, Event] = {}
    for n in range(1, MAX_PAGES + 1):
        lus = lire_liste(site.page("/sortir/" if n == 1 else f"/sortir/?_paged={n}"))
        neufs = [e for e in lus if e.key not in evs]
        evs.update({e.key: e for e in neufs})
        if n > 1 and not neufs:
            break
    details: dict[str, dict] = etat.setdefault("rennes", {})
    a_lire = [e for e in sorted(evs.values(), key=lambda e: e.date_debut, reverse=True) if e.url not in details]
    for e in a_lire[:MAX_DETAILS]:
        try:
            details[e.url] = lire_detail(site.page(e.url))
        except Exception as exc:
            log.debug("détail %s : %s", e.url, exc)
    for e in evs.values():
        d = details.get(e.url, {})
        e.lieu, e.heure = d.get("lieu"), None if e.date_fin else d.get("heure")
        e.ville, e.departement = d.get("ville") or e.ville, d.get("departement") or e.departement
        if d.get("musique") and canon(e.categorie_source or "") in ("incontournables", "evenements", "autre", ""):
            e.categorie_source = "Concerts"
    etat["rennes"] = {u: d for u, d in details.items() if f"{NOM}|{u}" in evs}
    return list(evs.values()), {}
