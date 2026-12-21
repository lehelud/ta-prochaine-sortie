"""Spectable : une liste par genre musical, plus les autres rubriques découvertes dans les liens des pages."""

from __future__ import annotations

import re
from urllib.parse import urljoin

from selectolax.lexbor import LexborHTMLParser as HTMLParser

from commun import (
    LIBELLES,
    Event,
    Site,
    canon,
    cartes,
    joli,
    lire_dates,
    lire_heure,
    lire_prix,
    lire_statut,
    log,
    textes,
    titre_de,
)

NOM = "Spectable"
BASE = "https://www.spectable.com"
MOTIF = re.compile(r"spectable\.com/([a-z0-9-]+)-(\d{5})/agenda-culturel/([a-z0-9-]+)/[^/]+/(\d+)$")
RUBRIQUE = re.compile(r"/bretagne/agenda-culturel/(?:[a-z0-9-]+/)*([a-z0-9-]+)/n_(\d+)-l_31\.php$")
GENRES = {
    1532: ("musique-classique", "Musique classique"),
    66: ("jazz-blues", "Jazz, Blues"),
    2987: ("ska-reggae-dub", "Ska, Reggae, Dub"),
    2988: ("rap-hip-hop-soul", "Rap, Hip-hop, Soul"),
    67: ("pop-rock-electro", "Pop/Rock/Electro"),
    286: ("musique-actuelles", "Musiques actuelles"),
    64: ("traditionnelle-monde", "Traditionnelle, du monde"),
    68: ("chanson", "Chanson"),
}
MAX_PAGES = 12
MAX_RUBRIQUES = 14


def lire_liste(doc: HTMLParser, categorie: str) -> list[Event]:
    evs = []
    for url, bloc in cartes(doc, MOTIF, BASE):
        m = MOTIF.search(url)
        titre = titre_de(bloc, MOTIF, BASE)
        corps = [t for t in textes(bloc) if t != titre]
        dates = lire_dates(" ".join(t for t in corps if len(t) < 60))
        if not m or not titre or not dates:
            continue
        ville, lieu = None, None
        for i, t in enumerate(corps):
            if v := re.search(rf"^(.*?)\s*\(?{m[2]}\)?", t):
                ville = v[1].strip(" -,(") or None
                avant = corps[i - 1] if i else ""
                if avant and not lire_dates(avant) and not lire_prix(avant) and canon(avant.split(" - ")[-1]) not in LIBELLES and len(avant) < 90:
                    lieu = joli(avant)
                if ville and " - " in ville:
                    lieu, ville = (joli(x) for x in ville.rsplit(" - ", 1))
                break
        texte = " ".join(corps)
        evs.append(Event(key=f"{NOM}|{m[4]}|{dates[0]}", url=url, titre=joli(titre), date_debut=dates[0], date_fin=dates[1], heure=lire_heure(" ".join(t for t in corps if re.search(r"\d\s?h", t))), ville=ville or m[1].replace("-", " ").title(), departement=m[2][:2], lieu=lieu, categorie_source=categorie, prix=lire_prix(texte), statut=lire_statut(texte)))
    return evs


def collecter(etat: dict) -> tuple[list[Event], dict]:
    site = Site(BASE, pause=2)
    evs: dict[str, Event] = {}
    file = [(f"/bretagne/agenda-culturel/concert/{slug}/n_{i}-l_31.php", lib) for i, (slug, lib) in GENRES.items()]
    vues = {62, *GENRES}
    faites = 0
    while file and faites < len(GENRES) + MAX_RUBRIQUES:
        chemin, lib = file.pop(0)
        faites += 1
        deja: set[str] = set()
        for n in range(1, MAX_PAGES + 1):
            try:
                doc = site.page(chemin if n == 1 else f"{chemin}?page={n}")
            except Exception as exc:
                log.warning("%s %s page %d : %s", NOM, lib, n, str(exc)[:120])
                break
            lus = lire_liste(doc, lib)
            if not {e.key for e in lus} - deja:
                break
            for e in lus:
                deja.add(e.key)
                if (x := evs.get(e.key)) and lib not in (x.categorie_source or ""):
                    x.categorie_source = f"{x.categorie_source}|{lib}"
                else:
                    evs.setdefault(e.key, e)
            for a in doc.css("a[href]"):
                if (m := RUBRIQUE.search(urljoin(BASE, a.attributes.get("href") or ""))) and int(m[2]) not in vues:
                    vues.add(int(m[2]))
                    if canon(m[1]) in LIBELLES:
                        file.append((a.attributes["href"] or "", m[1].replace("-", " ")))
    return list(evs.values()), {}
