from datetime import date

import pytest
from selectolax.lexbor import LexborHTMLParser as HTMLParser

from commun import Robots, joli, lire_dates, lire_heure, lire_prix, lire_statut
from sources import festfr, infoconcert, spectable, tourisme_bretagne, tourisme_rennes

AUJ = date(2026, 12, 21)


@pytest.mark.parametrize(
    ("texte", "attendu"),
    [
        ("vendredi 16 juillet 2027 à 14h30", ("2027-07-16", None)),
        ("Du 12 Octobre au 30 Décembre", ("2026-10-12", "2026-12-30")),
        ("Du 21 au 31 Décembre", ("2026-12-21", "2026-12-31")),
        ("Du 5 Décembre au 2 Janvier 2027", ("2026-12-05", "2027-01-02")),
        ("Du 4 Avril au 2 Janvier 2027", ("2026-04-04", "2027-01-02")),
        ("Le Lundi 21 Déc. à 16:00", ("2026-12-21", None)),
        ("mar 12 janv mar. 12 janv.", ("2027-01-12", None)),
        ("sam 23 janv sam. 23 et dim. 24 janv.", ("2027-01-23", "2027-01-24")),
        ("27 nov. 2026 03 janv. 2027", ("2026-11-27", "2027-01-03")),
        ("Demain à 10h30", ("2026-12-22", None)),
        ("1er août 2027", ("2027-08-01", None)),
        ("sans date", None),
    ],
)
def test_dates(texte, attendu):
    assert lire_dates(texte, AUJ) == attendu


def test_petits_lecteurs():
    assert lire_heure("20h") == "20:00" and lire_heure("de 17:00") == "17:00"
    assert lire_prix("12,95 € à 17,60 €") == {"min": 12.95, "max": 17.6, "gratuit": False}
    assert lire_prix("Entrée libre")["gratuit"] and lire_prix("") is None
    assert lire_statut("COMPLET") == "complet" and lire_statut("Concert annulé") == "annule"
    assert joli("FESTIVAL LES VIEILLES CHARRUES") == "Festival les Vieilles Charrues"


def test_robots():
    r = Robots("User-agent: *\nDisallow: /api/\nDisallow: /*listpage=1$\nCrawl-delay: 20\nUser-agent: GPTBot\nDisallow: /")
    assert r.delai == 20
    assert not r.autorise("https://x.fr/api/z") and not r.autorise("https://x.fr/a?listpage=1")
    assert r.autorise("https://x.fr/a?listpage=12")


def test_infoconcert():
    h = """<article><div>16</div><h2><a href="/artiste/feu-1/concerts">FEU! CHATTERTON</a> / <a href="/artiste/thea-2/concerts">THEA</a></h2>
    <p>dimanche 16 mai 2027 à 20h00</p><a href="/ville/saint-brieuc-2654">Saint Brieuc (22)</a><a href="/salle/x-1/concerts">Place Poulain Corbion A Saint Brieuc</a>
    <a href="/festival/art-rock-1/concerts">FESTIVAL ART ROCK</a><span>à partir de</span> 48,50 €<a href="/concerts/concert-feu-saint-brieuc-1985283">Voir plus</a></article>"""
    ev, artiste = infoconcert.lire_article(HTMLParser(h).css_first("article"))
    assert (ev.titre, ev.date_debut, ev.heure, ev.ville, ev.departement) == ("Feu! Chatterton / Thea", "2027-05-16", "20:00", "Saint Brieuc", "22")
    assert ev.lieu == "Place Poulain Corbion" and ev.festival == "Festival Art Rock" and ev.prix["min"] == 48.5
    assert artiste == "/artiste/feu-1/concerts" and ev.key == "Infoconcert|1985283"


def test_tourisme_bretagne():
    h = """<div>{}</div>""".format(
        "".join(
            f"""<article><a href="https://www.tourismebretagne.com/preparer-mon-sejour/agenda/x-carantec-fr-{i}/"><img alt="x"><div>Du 13 Décembre au 2 Janvier 2027</div>
        <span>Salon d'hiver {i}</span><p>EXPOSITION</p><p>Le 3 mars, 40 peintres</p><p><i>\ue900</i> Carantec</p></a></article>"""
            for i in (1, 2)
        )
    )
    evs = tourisme_bretagne.lire_liste(HTMLParser(h))
    assert len(evs) == 2 and evs[0].titre == "Salon d'hiver 1" and evs[0].ville == "Carantec" and evs[0].categorie_source == "EXPOSITION" and evs[0].date_fin == "2027-01-02"


def test_tourisme_rennes():
    h = """<div><div class="c"><a href="/sortir/titan-17-janvier/"><img></a><span>Incontournables</span><h3><a href="/sortir/titan-17-janvier/">Titan – 17 janvier 17h</a></h3><span>17 janvier 2027</span><span>Entre 35€ et 45€</span></div>
    <div class="c"><a href="/sortir/thabor/">Thabor</a><span>Spectacles</span><span>27 nov. 2026</span><span>03 janv. 2027</span></div></div>"""
    a, b = tourisme_rennes.lire_liste(HTMLParser(h))
    assert (a.date_debut, a.date_fin, a.categorie_source, a.prix["max"]) == ("2027-01-17", None, "Incontournables", 45)
    assert (b.titre, b.date_debut, b.date_fin) == ("Thabor", "2026-11-27", "2027-01-03")
    d = tourisme_rennes.lire_detail(HTMLParser("<main><p>Le 17 janvier 2027 de 17:00 à 18:20.</p><p>Art & Culture | Musique</p><p>20 place Ste-Anne</p><p>35000 Rennes</p></main>"))
    assert d["ville"] == "Rennes" and d["heure"] == "17:00" and d["musique"]


def test_spectable():
    h = """<ul><li><a href="/rennes-35000/agenda-culturel/musique/so-floyd/1234"><img></a><b>dim</b><b>10</b><b>janv</b><span>dim. 10 janv.</span><span>59 € à 95 €</span>
    <h2><a href="/rennes-35000/agenda-culturel/musique/so-floyd/1234">So Floyd</a></h2><span>LE LIBERTE</span><span>Rennes (35000)</span></li>
    <li><a href="/vannes-56000/agenda-culturel/musique/opera/99">Mon premier Opéra</a><span>sam. 23 et dim. 24 janv.</span></li></ul>"""
    a, b = spectable.lire_liste(HTMLParser(h), "Pop/Rock/Electro")
    assert (a.titre, a.lieu, a.ville, a.departement, a.prix["min"], a.date_debut[5:]) == ("So Floyd", "Le Liberte", "Rennes", "35", 59, "01-10")
    assert (b.ville, b.date_debut[5:], b.date_fin[5:]) == ("Vannes", "01-23", "01-24")


def test_festfr():
    h = """<div><div><h3><a href="https://www.fest.fr/generation-celine-1874034.html">Génération Céline</a></h3><p>Mercredi 13 janvier 2027 à 20h00</p><a href="/agenda/ille-et-vilaine/rennes">Rennes</a></div>
    <div><a href="/noel-2748279.html">Noël</a><p>Demain à 10h00</p><p>Pleurtuit (35)</p></div></div>"""
    a, b = festfr.lire_liste(HTMLParser(h), "ille-et-vilaine", "Concerts et musique")
    assert (a.ville, a.heure, a.date_debut) == ("Rennes", "20:00", "2027-01-13")
    assert b.ville == "Pleurtuit" and b.heure == "10:00"
