"""Infoconcert : concerts de Bretagne et de Loire-Atlantique. Le genre est lu une fois par artiste, puis gardé."""

from __future__ import annotations

import re
from urllib.parse import urljoin

from selectolax.lexbor import LexborNode as Node

from commun import (
    GENRES,
    Event,
    Site,
    canon,
    joli,
    lire_dates,
    lire_heure,
    lire_prix,
    lire_statut,
    log,
    propre,
    textes,
)

NOM = "Infoconcert"
BASE = "https://www.infoconcert.com"
LISTES = ["/concerts/concerts-par-region/bretagne-41", "/concerts/concerts-par-departement/loire-atlantique-44"]
MAX_PAGES = 40
MAX_GENRES = 120
DEPS = {"22", "29", "35", "44", "56"}


def lire_article(art: Node) -> tuple[Event, str | None] | None:
    def liens(motif: str) -> list[Node]:
        return [a for a in art.css("a[href]") if motif in (a.attributes.get("href") or "")]

    detail = [a.attributes["href"] for a in liens("/concerts/concert-")]
    ville = next((re.match(r"(.+?)\s*\((\d\d)\)", propre(a.text())) for a in liens("/ville/")), None)
    corps = textes(art)
    ligne = next((t for t in corps if re.search(r"\d{1,2}(er)? \w+ 20\d\d", t)), "")
    dates = lire_dates(ligne)
    if not detail or not ville or ville[2] not in DEPS or not dates:
        return None
    artistes: list[str] = []
    # la liste complète des artistes est dans le bloc dépliable, les noms du titre peuvent être coupés
    for a in art.css("dd a[href*='/artiste/']") or art.css("h2 a[href*='/artiste/']"):
        if (n := joli(a.text())) and n not in artistes:
            artistes.append(n)
    h2 = art.css_first("h2")
    titre = " / ".join(artistes[:5]) + ("…" if len(artistes) > 5 else "") or joli(h2.text(separator=" ") if h2 else "")
    if not titre:
        return None
    nom_ville = ville[1]
    salle = next((joli(re.sub(rf"\s+A\s+{re.escape(nom_ville.split()[0])}.*$", "", propre(a.text()), flags=re.I)) for a in liens("/salle/")), None)
    fest = next((joli(a.text()) for a in liens("/festival/")), None)
    artiste = next((a.attributes["href"] for a in liens("/artiste/")), None)
    # le prix et le statut sont hors du titre : « COMPLET » peut faire partie d'un nom d'artiste
    reste = " ".join(t for t in corps if joli(t) not in artistes)
    url = urljoin(BASE, detail[0] or "")
    ev = Event(
        key=f"{NOM}|{url.rsplit('-', 1)[-1]}",
        url=url,
        titre=titre,
        artistes=artistes[:15],
        date_debut=dates[0],
        heure=lire_heure(ligne.split(" à ")[-1]) if " à " in ligne else None,
        ville=nom_ville,
        departement=ville[2],
        lieu=salle,
        festival=fest,
        prix=lire_prix(reste),
        statut=lire_statut(reste),
        categorie_source="Concert",
    )
    return ev, artiste


def lire_genre(site: Site, chemin: str) -> str:
    doc = site.page(chemin)
    zone = doc.css_first("main") or doc.body
    for t in textes(zone) if zone else []:
        g = re.sub(r"^N°\s*\d+\s*", "", t)
        if canon(g) in GENRES:
            return g
    return ""


def collecter(etat: dict) -> tuple[list[Event], dict]:
    site = Site(BASE)
    evs: dict[str, Event] = {}
    artistes: dict[str, str] = {}
    for liste in LISTES:
        for n in range(1, MAX_PAGES + 1):
            doc = site.page(liste if n == 1 else f"{liste}?page={n}")
            avant = len(evs)
            arts = doc.css("article")
            for art in arts:
                if (x := lire_article(art)) and x[0].key not in evs:
                    evs[x[0].key] = x[0]
                    if x[1]:
                        artistes[x[0].key] = x[1]
            if not arts or len(evs) == avant:
                break
    genres: dict[str, str] = etat.setdefault("genres", {})
    a_lire = [c for c in dict.fromkeys(artistes[k] for k in sorted(artistes, key=lambda k: evs[k].date_debut)) if c not in genres]
    for c in a_lire[:MAX_GENRES]:
        try:
            genres[c] = lire_genre(site, c)
        except Exception as exc:  # un artiste illisible sera relu au prochain passage
            log.debug("genre %s : %s", c, exc)
    for k, c in artistes.items():
        if genres.get(c):
            evs[k].categorie_source = genres[c]
    log.info("%s : %d artistes sans genre lu", NOM, max(0, len(a_lire) - MAX_GENRES))
    return list(evs.values()), {}
