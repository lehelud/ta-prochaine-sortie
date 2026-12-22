"""Repère l'agenda d'un nouveau site : robots.txt, liens utiles, données structurées, extrait de page."""

import re
import sys
from collections import Counter
from urllib.parse import urljoin, urlsplit

from commun import Site, json_ld, lire_dates, textes

BASES = [
    "https://leliberte.fr",
    "https://www.antipode-rennes.fr",
    "https://www.ubu-rennes.com",
    "https://www.t-n-b.fr",
    "https://www.opera-rennes.fr",
]
MOTS = re.compile(r"agenda|programm|calendrier|saison|evenement|event|spectacle|concert", re.I)


def liens(doc, base: str) -> list[str]:
    tous = [urljoin(base, a.attributes.get("href") or "").split("#")[0] for a in doc.css("a[href]")]
    hote = urlsplit(base).netloc.removeprefix("www.")
    return list(dict.fromkeys(u for u in tous if urlsplit(u).netloc.removeprefix("www.") == hote))


def explorer(base: str) -> None:
    print("\n#####", base)
    site = Site(base)
    print("robots :", site.robots.regles[:25], "délai", site.robots.delai)
    doc = site.page("/")
    utiles = [u for u in liens(doc, base) if MOTS.search(u)]
    print("accueil :", utiles[:45])
    pages = [u for u in utiles if len(urlsplit(u).path.strip("/").split("/")) == 1 and urlsplit(u).path.strip("/")]
    for u in sorted(pages, key=lambda u: (not re.search(r"agenda|programm|calendrier", u), len(u)))[:2]:
        try:
            d = site.page(u)
        except Exception as exc:
            print("PAGE", u, "ÉCHEC", exc)
            continue
        ls = liens(d, base)
        print("PAGE", u, len(ls), "liens ; formes :", Counter("/".join(urlsplit(x).path.split("/")[:-1] or [""]) for x in ls).most_common(8))
        print("LD", Counter(str(x.get("@type")) for x in json_ld(d)).most_common(6), "ical/pagination", [x for x in ls if re.search(r"ical|\.ics|page[=/]\d", x)][:6])
        t = textes(d.css_first("main") or d.body)
        i = next((k for k, x in enumerate(t) if lire_dates(x)), 0)
        print("TEXTES", t[max(0, i - 8) : i + 50])
        zone = " ".join(((d.css_first("main") or d.body).html or "").split())
        zone = re.sub(r"<(script|style|svg)\b.*?</\1>", "", zone)
        m = re.search(re.escape(t[i]), zone) if t else None
        print("HTML", zone[max(0, (m.start() if m else 0) - 1500) :][:3500])


if __name__ == "__main__":
    for b in sys.argv[1:] or BASES:
        try:
            explorer(b)
        except Exception as exc:
            print("ÉCHEC", type(exc).__name__, exc)
