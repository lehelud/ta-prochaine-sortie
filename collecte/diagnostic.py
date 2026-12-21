"""Montre le contenu brut de quelques cartes par site, pour régler les lecteurs quand un site change."""

from commun import HTMLParser, Site, cartes, textes
from sources import festfr, tourisme_bretagne, tourisme_rennes

PAGES = [
    (tourisme_bretagne, "/preparer-mon-sejour/agenda/?listpage=2", None),
    (festfr, "/agenda/ille-et-vilaine/concerts-et-musique", None),
    (tourisme_rennes, "/sortir/?_paged=3", None),
    (tourisme_rennes, "/sortir/ben-plg/", "main"),
]


def montrer(doc: HTMLParser, module, selecteur: str | None) -> None:
    if selecteur:
        zone = doc.css_first(selecteur) or doc.body
        print("TEXTES", textes(zone)[:90])
        for s in doc.css('script[type="application/ld+json"]'):
            print("LD", s.text()[:900])
        return
    trouvees = list(cartes(doc, module.MOTIF, module.BASE))
    print(len(trouvees), "cartes ;", len(doc.css("a[href]")), "liens ;", len(doc.css("article")), "articles")
    for url, bloc in trouvees[3:6]:
        print("URL", url, "\nTEXTES", textes(bloc)[:30], "\nLIENS", [a.attributes.get("href") for a in bloc.css("a[href]")][:12])
        print("HTML", " ".join((bloc.html or "").split())[:1800])
    if not trouvees:
        print("LIENS", [a.attributes.get("href") for a in doc.css("a[href]")][:80])
        for a in doc.css("article")[:1]:
            print("HTML", " ".join((a.html or "").split())[:2500])


if __name__ == "__main__":
    for module, chemin, selecteur in PAGES:
        print("\n#####", module.NOM, chemin)
        try:
            montrer(Site(module.BASE).page(chemin), module, selecteur)
        except Exception as exc:
            print("ÉCHEC", exc)
