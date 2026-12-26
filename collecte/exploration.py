"""Repère l'agenda d'un nouveau site : robots.txt, liens utiles, données structurées, extrait de page."""

import re
import sys
from collections import Counter
from urllib.parse import urljoin, urlsplit

import httpx

from commun import USER_AGENT, Site, json_ld, lire_dates, textes
from sources import cinemas_independants

# (site, pages à montrer) ; sans page, on suit les liens de l'accueil
CIBLES: dict[str, list[str]] = {
    "https://www.lemc2.com": ["/agenda/"],
}
MOTS = re.compile(r"agenda|programm|calendrier|saison|evenement|event|spectacle|concert", re.I)


def liens(doc, base: str) -> list[str]:
    tous = [urljoin(base, a.attributes.get("href") or "").split("#")[0] for a in doc.css("a[href]")]
    hote = urlsplit(base).netloc.removeprefix("www.")
    return list(dict.fromkeys(u for u in tous if urlsplit(u).netloc.removeprefix("www.") == hote))


def explorer(base: str) -> None:
    print("\n#####", base)
    site = Site(base)
    print("robots :", site.robots.regles[:25], "délai", site.robots.delai)
    for u in CIBLES.get(base) or ["/"]:
        try:
            d = site.page(u)
        except Exception as exc:
            print("PAGE", u, "ÉCHEC", exc)
            continue
        ls = liens(d, base)
        print("PAGE", u, len(ls), "liens ; formes :", Counter("/".join(urlsplit(x).path.split("/")[:-1] or [""]) for x in ls).most_common(8))
        print("UTILES", [x for x in ls if MOTS.search(x)][:30])
        print("LD", Counter(str(x.get("@type")) for x in json_ld(d)).most_common(6), "ical/pagination", [x for x in ls if re.search(r"ical|\.ics|page[=/]\d", x)][:6])
        for x in json_ld(d):
            if "Event" in str(x.get("@type")):
                print("EVENT", str({k: v for k, v in x.items() if k != "description"})[:1500])
        t = textes(d.css_first("main") or d.body)
        i = next((k for k, x in enumerate(t) if lire_dates(x)), 0)
        print("TEXTES", t[max(0, i - 12) : i + 60])
        zone = " ".join(((d.css_first("main") or d.body).html or "").split())
        zone = re.sub(r"url\(data:[^)]*\)|https?://[^\s\"']{90,}", "…", zone)
        zone = re.sub(r"<(script|style|svg)\b.*?</\1>", "", zone)
        m = re.search(re.escape(t[i]), zone) if t else None
        print("HTML", zone[max(0, (m.start() if m else 0) - 700) :][:2600])


def essayer(source) -> None:
    """Passe le vrai lecteur d'une source, sans rien envoyer."""
    evs, _ = source.collecter({})
    print("\nLECTEUR", source.NOM, len(evs), "événements ;", Counter(f"{e.lieu} ({e.ville}, {e.departement})" for e in evs))
    print("JOURS", sorted(Counter(e.date_debut for e in evs).items()))
    print("HEURES", sorted(Counter((e.heure or "?")[:2] for e in evs).items()), "précis", sum(e.precis for e in evs))
    for e in evs[:: max(1, len(evs) // 40)]:
        print("EV", e.date_debut, e.heure, e.titre, "|", e.lieu, "|", e.ville, "|", e.url)


def champs_cinema() -> None:
    """Champs réellement servis par l'API des cinémas indépendants."""
    d = httpx.get(cinemas_independants.API, params={"size": 2}, headers={"User-Agent": USER_AGENT}, timeout=60).json()
    print("API total", d.get("total"), "suite", str(d.get("next"))[:200])
    for x in d.get("results", []):
        print("LIGNE", {k: str(v)[:90] for k, v in x.items()})


if __name__ == "__main__":
    for essai in (champs_cinema, lambda: essayer(cinemas_independants)):
        try:
            essai()
        except Exception as exc:
            print("LECTEUR ÉCHEC", type(exc).__name__, exc)
    for b in sys.argv[1:]:
        try:
            explorer(b)
        except Exception as exc:
            print("ÉCHEC", type(exc).__name__, exc)
