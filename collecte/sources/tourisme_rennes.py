"""Destination Rennes : liste paginée (?_paged=N), puis la page de chaque événement pour les dates, la salle et le thème."""

from __future__ import annotations

import re

from selectolax.lexbor import LexborHTMLParser as HTMLParser

from commun import (
    Event,
    Site,
    canon,
    cartes,
    lire_dates,
    lire_heure,
    lire_prix,
    lire_statut,
    log,
    position,
    propre,
    textes,
)

NOM = "Tourisme Rennes"
BASE = "https://www.tourisme-rennes.com"
MOTIF = re.compile(r"tourisme-rennes\.com/sortir/[a-z0-9%-]+/?$", re.I)
MAX_PAGES = 95
MAX_DETAILS = 450
MAX_DATES = 12


def lire_liste(doc: HTMLParser) -> list[tuple[Event, str]]:
    """Ordre d'une carte : dates, (« +3 autres dates »), type, titre, prix. Renvoie aussi le texte des dates."""
    evs = []
    for url, bloc in cartes(doc, MOTIF, BASE):
        t = textes(bloc)
        i = next((k for k, x in enumerate(t) if len(x) < 45 and lire_dates(x)), None)
        if i is None:
            continue
        reste = [x for x in t[i + 1 :] if not x.startswith("+")]
        dates = lire_dates(t[i])
        badge = next((st for x in reste if len(x) < 12 and (st := lire_statut(x)) != "inconnu"), "inconnu")
        reste = [x for x in reste if len(x) >= 12 or lire_statut(x) == "inconnu"]
        if len(reste) < 2 or not dates:
            continue
        suite = " ".join(reste[2:])
        ev = Event(
            key=f"{NOM}|{url}|{dates[0]}",
            url=url,
            titre=reste[1],
            date_debut=dates[0],
            date_fin=dates[1],
            ville="Rennes",
            departement="35",
            categorie_source=reste[0],
            prix=lire_prix(suite),
            statut=badge,
        )
        evs.append((ev, " ".join(x for x in t[i:] if x == t[i] or x.startswith("+"))))
    return evs


def lire_detail(doc: HTMLParser) -> dict:
    zone = doc.css_first("main") or doc.body
    t = textes(zone) if zone else []
    fin = next((k for k, x in enumerate(t) if canon(x) == "dautresideesdesorties"), len(t))
    t = t[:fin]

    def apres(titre: str, arrets: tuple[str, ...], n: int = 40) -> list[str]:
        if titre not in t:
            return []
        i = t.index(titre) + 1
        j = next((k for k in range(i, len(t)) if t[k] in arrets), min(len(t), i + n))
        return t[i:j]

    d: dict = {}
    dates = []
    for x in apres("Dates", ("Adresse", "Contacter", "Accès", "Thème", "Tarif", "Tarifs")):
        if x.startswith("Le ") and (q := lire_dates(x)) and not q[1]:
            dates.append([q[0], lire_heure(re.split(r" à | de ", x, maxsplit=1)[-1]) if re.search(r" à | de ", x) else None])
    d["dates"] = dates
    adresse = apres("Adresse", ("Contacter", "Accès", "Thème", "Public", "Itinéraire", "Voir sur la carte"), 6)
    cp = next((k for k, x in enumerate(adresse) if re.match(r"\d{5}\b", x)), None)
    if cp is not None:
        code, ville = adresse[cp][:5], propre(adresse[cp][5:])
        d["ville"], d["departement"] = ville, code[:2]
        if cp >= 2 or (cp == 1 and not re.match(r"\d", adresse[0])):
            d["lieu"] = adresse[0]
        d["adresse"] = f"{adresse[cp - 1] if cp else ''} {adresse[cp]}".strip()
    d["theme"] = " | ".join(apres("Thème", ("Public", "Prix", "Accès"), 4))
    longs = [x for x in t if len(x) > 90 and "données" not in x and "RGPD" not in x]
    d["description"] = " ".join(longs)[:300]
    return d


def collecter(etat: dict) -> tuple[list[Event], dict]:
    site = Site(BASE)
    lus: dict[str, tuple[Event, str]] = {}
    for n in range(1, MAX_PAGES + 1):
        neufs = [x for x in lire_liste(site.page("/sortir/" if n == 1 else f"/sortir/?_paged={n}")) if x[0].url not in lus]
        lus.update({x[0].url: x for x in neufs})
        if n > 1 and not neufs:
            break
    details: dict[str, dict] = etat.setdefault("details", {})
    # une page est relue si ses dates ont changé dans la liste
    a_lire = [(e, sig) for e, sig in sorted(lus.values(), key=lambda x: x[0].date_debut) if details.get(e.url, {}).get("sig") != sig]
    for e, sig in a_lire[:MAX_DETAILS]:
        try:
            d = lire_detail(site.page(e.url))
            if d.get("adresse"):
                d["position"] = position(d["adresse"])
            details[e.url] = {**d, "sig": sig}
        except Exception as exc:
            log.debug("détail %s : %s", e.url, exc)
    etat["details"] = {u: d for u, d in details.items() if u in lus}

    evs = []
    for e, _ in lus.values():
        d = details.get(e.url, {})
        e.lieu, e.description = d.get("lieu"), d.get("description")
        e.ville, e.departement = d.get("ville") or e.ville, d.get("departement") or e.departement
        if pos := d.get("position"):
            e.lat, e.lon, e.precis = pos[0], pos[1], True
        if "Musique" in d.get("theme", "") and canon(e.categorie_source or "") in ("incontournables", "evenements", "loisirs", "autre"):
            e.categorie_source = "Concerts"
        dates = d.get("dates") or []
        if len(dates) == 1:
            e.heure = dates[0][1]
        if 1 < len(dates) <= MAX_DATES:
            evs += [Event(**{**e.__dict__, "key": f"{NOM}|{e.url}|{j}T{h or ''}", "date_debut": j, "date_fin": None, "heure": h}) for j, h in dates]
        else:
            evs.append(e)
    return evs, {}
