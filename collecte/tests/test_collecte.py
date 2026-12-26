from datetime import date

import httpx
import pytest
from selectolax.lexbor import LexborHTMLParser as HTMLParser

import genres
from commun import Robots, joli, lire_dates, lire_heure, lire_prix, lire_statut
from sources import (
    cinemas_independants,
    festfr,
    infoconcert,
    salles_rennes,
    spectable,
    stade_rennais,
    tourisme_bretagne,
    tourisme_rennes,
)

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
    carte = """<div><article><a href="https://www.tourismebretagne.com/preparer-mon-sejour/agenda/x-fr-{}/"><img><p><span>Du</span> <b>13</b> <i>Décembre</i> <span>au</span> <b>2</b> <i>Janvier</i> <i>2027</i></p>
    <span>1 salon d'hiver</span><p>EXPOSITION</p><p>Le 3 mars, 40 peintres</p><p><i>\ue900</i> Carantec</p></a></article></div>"""
    evs = tourisme_bretagne.lire_liste(HTMLParser("<div>" + carte.format(1) + carte.format(2) + "</div>"))
    e = evs[0]
    assert len(evs) == 2 and (e.titre, e.ville, e.categorie_source, e.date_debut, e.date_fin) == ("1 salon d'hiver", "Carantec", "EXPOSITION", "2026-12-13", "2027-01-02")


def test_tourisme_rennes():
    h = """<div><div><a href="/sortir/ben-plg/"><img></a><a href="/sortir/ben-plg/"><p>04 février 2027</p><p>+3 autres dates</p><p>Concerts</p><h3>Ben plg</h3><p>Entre 35€ et 45€</p></a></div>
    <div><a href="/sortir/thabor/"><p>27 nov. 2026 -> 03 janv. 2027</p><p>Complet</p><p>Spectacles</p><p>Thabor</p></a></div></div>"""
    (a, sig), (b, _) = tourisme_rennes.lire_liste(HTMLParser(h))
    assert (a.titre, a.date_debut, a.categorie_source, a.prix["max"], sig) == ("Ben plg", "2027-02-04", "Concerts", 45, "04 février 2027 +3 autres dates")
    assert b.statut == "complet" and b.categorie_source == "Spectacles" and (b.titre, b.date_debut, b.date_fin) == ("Thabor", "2026-11-27", "2027-01-03")
    d = tourisme_rennes.lire_detail(
        HTMLParser(
            "<main><p>Dates</p><p>Le 04 février 2027 à 20:30</p><p>Le 5 février 2027 de 17:00 à 18:20.</p><p>Adresse</p><p>Antipode</p><p>75 avenue Jules Maniez</p><p>35000 Rennes</p><p>Contacter</p><p>Thème</p><p>Musique</p><p>Public</p><p>D'autres idées de sorties</p><p>Thème</p></main>"
        )
    )
    assert d["dates"] == [["2027-02-04", "20:30"], ["2027-02-05", "17:00"]]
    assert (d["lieu"], d["ville"], d["departement"], d["adresse"], d["theme"]) == ("Antipode", "Rennes", "35", "75 avenue Jules Maniez 35000 Rennes", "Musique")


def test_spectable():
    h = """<ul><li><a href="/rennes-35000/agenda-culturel/musique/so-floyd/1234"><img></a><b>dim</b><b>10</b><b>janv</b><span>dim. 10 janv.</span><span>59 € à 95 €</span>
    <h2><a href="/rennes-35000/agenda-culturel/musique/so-floyd/1234">So Floyd</a></h2><span>LE LIBERTE</span><span>Rennes (35000)</span></li>
    <li><a href="/vannes-56000/agenda-culturel/musique/opera/99">Mon premier Opéra</a><span>sam. 23 et dim. 24 janv.</span></li></ul>"""
    a, b = spectable.lire_liste(HTMLParser(h), "Pop/Rock/Electro")
    assert (a.titre, a.lieu, a.ville, a.departement, a.prix["min"], a.date_debut[5:]) == ("So Floyd", "Le Liberte", "Rennes", "35", 59, "01-10")
    assert (b.ville, b.date_debut[5:], b.date_fin[5:]) == ("Vannes", "01-23", "01-24")


def test_festfr():
    carte = """<section class="item"><a itemprop="url" href="https://www.fest.fr/douce-nuit-{0}.html"><h2 itemprop="name">Douce Nuit</h2><span itemprop="location"><span itemprop="addressLocality">Thorigné-Fouillard</span></span>
    <span itemprop="category">Concerts et Musique</span><div itemprop="startDate" content="2026-12-23T15:30Z">Mercredi 23 décembre 2026 à 16h30</div><div class="ptDescription">Ensemble baroque</div></a><a href="https://www.fest.fr/douce-nuit-{0}.html">En savoir plus</a></section>"""
    a, b = festfr.lire_liste(HTMLParser(f"<div>{carte.format(27002)}{carte.format(27003)}</div>"), "ille-et-vilaine", "Concerts et musique")
    assert (a.titre, a.ville, a.heure, a.date_debut, a.description) == ("Douce Nuit", "Thorigné-Fouillard", "16:30", "2026-12-23", "Ensemble baroque")


def test_genres():
    assert genres.nom_artiste("Concert - Léon Phal") == "Léon Phal"
    assert genres.nom_artiste("Ben L'Oncle Soul - Tournée") == "Ben L'Oncle Soul"
    assert genres.nom_artiste("Concert de Noël") is None and genres.nom_artiste("Fête de la musique") is None
    rep = {"artists": [{"name": "Archive", "tags": [{"name": "trip hop", "count": 9}, {"name": "rock", "count": 4}, {"name": "x", "count": 0}]}, {"name": "Archive X", "tags": [{"name": "metal", "count": 50}]}]}
    assert genres.choisir("Archive", rep) == "trip hop, rock"
    assert genres.choisir("Rose", {"artists": [{"name": "Rose"}]}) == ""


def test_liberte():
    doc = HTMLParser("""<article salle="letage" class=""><a href="https://leliberte.fr/spectacles/zed/" class="link"></a><div class="links"><a><span>Réserver</span></a></div>
      <div class="informations"><div class="titre">Zed Yun Pavarotti</div><div class="dates"><div class="">03 Fév 2027 - 20:00</div></div><div class="salle">L'Étage</div></div></article>
      <article salle="leliberte" class="complet"><a href="https://leliberte.fr/spectacles/fabrice/" class="link"></a><div class="links"></div>
      <div class="informations"><div class="titre">Fabrice Eboué</div><div class="dates"><div>12 Fév 2027 - complet</div><div>13 Fév 2027 - 00:00</div></div></div></article>""")
    a, b, c = salles_rennes.liberte_liste(doc)
    assert (a.titre, a.lieu, a.date_debut, a.heure, a.statut) == ("Zed Yun Pavarotti", "L'Étage", "2027-02-03", "20:00", "inconnu")
    assert (b.date_debut, b.statut, c.date_debut, c.heure) == ("2027-02-12", "complet", "2027-02-13", None)


def test_antipode():
    bloc = '<div class="mosaique-evt-date-block"><span>{}</span> <span>{}</span> <span>{}</span> <span>2027</span></div>'
    doc = HTMLParser(
        '<article><a href="/agenda/expo" class="mosaique-evt-item">' + bloc.format("sam.", "06", "mars") + bloc.format("ven.", "02", "avril")
        + '<h3 class="mosaique-evt-titre">At The Edge</h3><div class="mosaique-evt-type"><span>Exposition</span></div><div class="mosaique-evt-etiquette">Gratuit</div></a></article>'
        + '<article><a href="/agenda/quiz" class="mosaique-evt-item">' + bloc.format("ven.", "05", "mars")
        + '<h3 class="mosaique-evt-titre">Quiz</h3><div class="mosaique-evt-etiquette">Complet</div><div class="mosaique-evt-etiquette">Hors les murs</div></a></article>'
    )
    a, b = salles_rennes.antipode_liste(doc)
    assert (a.date_debut, a.date_fin, a.prix["gratuit"], a.categorie_source) == ("2027-03-06", "2027-04-02", True, "Exposition | Gratuit")
    assert (b.date_debut, b.date_fin, b.statut, b.lieu) == ("2027-03-05", None, "complet", None)


@pytest.mark.parametrize(
    ("texte", "attendu"),
    [
        ("28 — 30 jan 2027", (("2027-01-28", "2027-01-30"), None)),
        ("29 jan — 05 fév 2027", (("2027-01-29", "2027-02-05"), None)),
        ("Ven 12 mar — 20h30", (("2027-03-12", None), "20:30")),
        ("Ven 13 nov — 20h30", None),  # déjà passé : le 13 novembre 2027 est un samedi
    ],
)
def test_tnb_dates(texte, attendu, monkeypatch):
    monkeypatch.setattr("commun.aujourdhui", lambda: date(2026, 12, 22))
    assert salles_rennes.tnb_dates(texte) == attendu


def test_opera():
    def jours(t):
        return [d[0] for d in salles_rennes.dates_listees(t)]

    assert jours("6, 11 février et 13, 15 mai 2027") == ["2027-02-06", "2027-02-11", "2027-05-13", "2027-05-15"]
    assert jours("Samedis 23 janvier, 20 février, 13 mars, 3 avril, 18 mai, 9 et 19 juin 2027")[-2:] == ["2027-06-09", "2027-06-19"]
    assert salles_rennes.dates_listees("Du 29 décembre 2026 au 3 janvier 2027") == [("2026-12-29", "2027-01-03")]
    doc = HTMLParser("""<article class="node--type-event"><div class="field--name-field-categories"><div class="field-item"> Concert </div></div><h2 class="node-title"><span>Lux</span></h2>
      <div class="field--name-body"><div class="field-item"><p>Vendredi 22 janvier 2027 à 20h</p><p><u>HORS LES MURS</u></p><p><strong>Auditorium des Champs Libres, Rennes</strong></p></div></div>
      <div class="readmore"><a href="/fr/evenement/lux">+</a></div></article>""")
    (e,) = salles_rennes.opera_liste(doc)
    assert (e.date_debut, e.heure, e.lieu, e.ville) == ("2027-01-22", "20:00", "Auditorium des Champs Libres", "Rennes")


def test_ubu():
    carte = '<div><a href="https://www.lestrans.com/agenda-ubu/{0}/"><span>ven.</span><span>08</span><span>Jan.</span><span>00H-06H</span><span>{1}</span><span>{0}</span><span>Tickets</span></a></div>'
    doc = HTMLParser(carte.format("disconnect", "Techno Cambrousse présente") + carte.format("melou", "Les Trans présentent"))
    assert [t for _, t in salles_rennes.ubu_liste(doc)] == ["disconnect", "melou"]
    d = salles_rennes.ubu_detail(HTMLParser('<div id="lieuagenda"> UBU</div><div id="infosagenda"><div id="date"> vendredi 08 janvier 2027</div><div id="heurevt">00H-06H</div><div id="tarifs">De 15,99€ à 20€</div></div>'))
    assert (d["dates"], d["heure"], d["prix"]["max"], d["lieu"]) == (("2027-01-08", None), None, 20.0, "Ubu")


def test_grand_logis(monkeypatch):
    monkeypatch.setattr("commun.aujourdhui", lambda: date(2026, 12, 22))
    jour = '<p class="dateBloc__item"><span>{}</span> <span>{}</span> <span>janv</span></p>'
    doc = HTMLParser(
        '<a href="https://legrandlogis-bruz.fr/spectacle/ala-ni/" class="listSpectacle__item"><div class="dateBloc"><p><span>Vendredi</span> <span>08</span> <span>janv</span> <span class="dateBloc__item__hour">20h30</span></p></div><h2 class="listSpectacle__item__title"><small> Jazz / soul </small><span>Ala.ni</span></h2></a>'
        '<a href="/spectacle/semaine/" class="listSpectacle__item"><div class="dateBloc">' + jour.format("Samedi", 23) + "<p>au</p>" + jour.format("Samedi", 30)
        + '</div><h2 class="listSpectacle__item__title"><small>jazz manouche / swing</small><span>Semaine</span></h2></a>'
    )
    a, b = salles_rennes.logis_liste(doc)
    assert (a.titre, a.date_debut, a.heure, a.categorie_source, a.ville) == ("Ala.ni", "2027-01-08", "20:30", "Jazz", "Bruz")
    assert (b.date_debut, b.date_fin, b.categorie_source) == ("2027-01-23", "2027-01-30", "Concert")


def test_emc2():
    def carte(slug, titre, quand, genre="Humour", complet=""):
        return f'<a href="https://www.lemc2.com/agenda/{slug}/">{complet}<div><span>{genre}</span><h3>{titre}</h3><div>{quand}</div></div></a>'

    doc = HTMLParser(
        '<nav><a href="https://www.lemc2.com/agenda/">Agenda</a></nav><div>'
        + carte("louis-cattelat", "LOUIS CATTELAT", "Samedi 13 février 2027 - 20h00")
        + carte("vdb", "THOMAS VDB", "Mercredi 21 avril 2027 - 20h30", complet="<div>Événement complet</div>")
        + carte("vdb-2", "THOMAS VDB", "Jeudi 22 avril 2027 - 20h30", complet='<img alt="Événement complet">')
        + carte("loup", "LE LOUP", "Samedi 10 avril 2027 - 15h00", "Jeunesse")
        + "<div>" + carte("gallo-4", "VERONIQUE GALLO", "Samedi 29 mai 2027 - 20h00") + '<a href="https://www.lemc2.com/agenda/gallo-3/">Événement reporté au 16/10/2027</a></div></div>'
    )
    a, b, c, d, e = salles_rennes.emc2_liste(doc)
    assert (a.titre, a.date_debut, a.heure, a.lieu, a.ville, a.categorie_source, a.statut) == ("Louis Cattelat", "2027-02-13", "20:00", "L'EMC2", "Saint-Grégoire", "Humour", "inconnu")
    assert (b.statut, b.categorie_source, c.statut, d.categorie_source) == ("complet", "Humour", "complet", "Spectacle | Jeune public")
    assert (e.date_debut, e.statut) == ("2027-05-29", "reporte")


@pytest.mark.parametrize(
    ("texte", "publie", "match", "attendu"),
    [
        ("Les places pour le match, dimanche 6 septembre à 17h15, seront mises en vente ce vendredi à partir de 14h.", date(2026, 8, 28), "2026-09-06", {"vente": "2026-08-28", "vente_heure": "14:00"}),
        ("La billetterie grand public ouvrira ses portes mercredi 29 septembre à 10h, les places des abonnés ayant été vendues.", date(2027, 9, 27), "2027-10-03", {"vente": "2027-09-29", "vente_heure": "10:00"}),
        ("La billetterie ouvrira lundi à 14h00 pour les abonnés. Ouverture des ventes à tous le 24 janvier à 14h.", date(2027, 1, 6), "2027-02-22", {"abonnes": "2027-01-11", "abonnes_heure": "14:00", "vente": "2027-01-24", "vente_heure": "14:00"}),
        ("Pour les PMR, la vente ouvre le 12 janvier à 10h.", date(2027, 1, 6), "2027-02-06", {"pmr": "2027-01-12", "pmr_heure": "10:00"}),
        ("Tarif réduit (étudiants, personne en situation de handicap) : 39 euros. Le match aura lieu le 6 février.", date(2027, 1, 6), "2027-02-06", {}),
        ("La billetterie est ouverte pour le match du 6 février.", date(2027, 1, 6), "2027-02-06", {}),
    ],
)
def test_srfc_dates(texte, publie, match, attendu):
    assert stade_rennais.dates_vente(texte, publie, match) == attendu


def test_srfc_titres_et_flux():
    a = stade_rennais.adversaire
    assert a("Stade rennais - Lens : la billetterie ouvre lundi") == "Lens"
    assert a("Stade rennais - PSG : les tarifs") == "PSG"
    assert a("Angers - Stade rennais : la billetterie visiteurs ouvre ce vendredi à 14h") is None
    flux = """<?xml version="1.0" encoding="utf-8"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><item><title>Stade rennais - Lens : la billetterie</title><link>https://www.stade-rennais-online.com/x.html</link><dc:date>2027-01-04T09:05:44Z</dc:date><description>&lt;p&gt;Ouverture &lt;b&gt;lundi&lt;/b&gt;&lt;/p&gt;</description></item>
    <item><title>T</title><link>https://f.fr/</link><pubDate>Mon, 21 Sep 2026 15:16:26 +0200</pubDate></item></channel></rss>"""
    x, y = stade_rennais.lire_flux(flux)
    assert (x.jour, x.texte, y.jour) == (date(2027, 1, 4), "Ouverture lundi", date(2026, 9, 21))
    assert stade_rennais.FORUM_OUVERT.search("la billetterie pour les packs europa league est ouverte")
    assert not stade_rennais.FORUM_OUVERT.search("quelqu'un sait quand la billetterie ouvrira ?")


def test_srfc_collecte(monkeypatch):
    monkeypatch.setattr(stade_rennais, "aujourdhui", lambda: date(2027, 1, 5))
    monkeypatch.setattr(stade_rennais, "position", lambda _: (48.1, -1.71))
    cal = {"matches": [{"date": "2027-02-06", "team1": "Stade Rennais FC 1901", "team2": "Olympique Lyonnais"}, {"date": "2027-01-30", "team1": "Stade Rennais FC 1901", "team2": "FC Lorient"}, {"date": "2027-01-02", "team1": "ES Troyes AC", "team2": "Stade Rennais FC 1901"}]}
    monkeypatch.setattr(stade_rennais.httpx, "get", lambda *_, **__: httpx.Response(200, json=cal, request=httpx.Request("GET", "https://x.fr")))
    art = "<item><title>{}</title><link>https://www.stade-rennais-online.com/{}.html</link><date>2027-01-04T09:00:00Z</date><description>x</description></item>"

    class FauxSite:
        def __init__(self, base):
            self.base = base

        def texte(self, _):
            if "forum" in self.base:
                raise RuntimeError("en panne")
            return "<rss>" + art.format("Stade rennais - Lyon : la billetterie", "lyon") + art.format("Brest - Stade rennais : billetterie visiteurs", "brest") + art.format("Un joueur prolonge", "j") + "</rss>"

        def page(self, _):
            return HTMLParser("<body><p>Le 7 janvier, vente au stade ouverte.</p><h1>Stade rennais - Lyon</h1><p>La vente au grand public ouvre jeudi 14 janvier à 14h.</p><h2>Sur le forum</h2><p>vente ouverte le 9 janvier</p></body>")

    monkeypatch.setattr(stade_rennais, "Site", FauxSite)
    etat: dict = {}
    evs, infos = stade_rennais.collecter(etat)
    lyon, lorient = evs
    assert (lyon.billetterie["vente"], lyon.billetterie["vente_heure"], lyon.a_confirmer) == ("2027-01-14", "14:00", True)
    assert (lorient.date_debut, lorient.heure, lorient.a_confirmer, lorient.billetterie) == ("2027-01-31", "15:00", False, {})
    assert [a["titre"] for a in infos["annonces"]] == ["Brest - Stade rennais : billetterie visiteurs"]
    evs, infos = stade_rennais.collecter(etat)  # au passage suivant : date gardée, rien de réannoncé
    assert evs[0].billetterie["vente"] == "2027-01-14" and not infos["annonces"]


def test_srfc_annonces_en_panne(monkeypatch):
    def panne(*_):
        raise stade_rennais.httpx.ConnectError("site en panne")

    monkeypatch.setattr(stade_rennais, "aujourdhui", lambda: date(2027, 1, 5))
    monkeypatch.setattr(stade_rennais, "position", lambda _: None)
    monkeypatch.setattr(stade_rennais, "Site", panne)
    cal = {"matches": [{"date": "2027-02-06", "team1": "Stade Rennais FC 1901", "team2": "Olympique Lyonnais"}]}
    monkeypatch.setattr(stade_rennais.httpx, "get", lambda *_, **__: httpx.Response(200, json=cal, request=httpx.Request("GET", "https://x.fr")))
    evs, infos = stade_rennais.collecter({})
    assert len(evs) == 1 and "site en panne" in infos["erreur"]


def _seance(**x):
    return {"film.title": "LE GARÇON ET LE HÉRON", "show.start": "2999-01-08T19:30:00Z", "cine.id": "7", "cine.nom": "Ciné Test", "cine.adresse": "1 rue du Test", "cine.cp": "35000", "cine.ville": "Rennes", "show.url": "https://ex.fr/s/1", **x}


def test_cinemas_convertir():
    e = cinemas_independants.convertir(_seance())
    assert (e.titre, e.lieu, e.ville, e.departement, e.date_debut, e.heure, e.url) == ("Le Garçon et le Héron", "Ciné Test", "Rennes", "35", "2999-01-08", "20:30", "https://ex.fr/s/1")
    assert cinemas_independants.convertir(_seance(**{"show.start": "2999-07-08T20:30:00"})).heure == "20:30"  # sans fuseau : déjà locale
    assert cinemas_independants.convertir(_seance(**{"show.url": "javascript:x"})).url.startswith("https://www.google.com/search?q=Cin%C3%A9+Test")
    for x in ({"cine.cp": "75005"}, {"cine.cp": 3500}, {"show.start": "2020-01-01T20:00:00Z"}, {"show.start": "bientôt"}, {"film.title": None}):
        assert cinemas_independants.convertir(_seance(**x)) is None


def test_cinemas_collecter(monkeypatch):
    monkeypatch.setattr(cinemas_independants.time, "sleep", lambda _: None)
    appels = []
    monkeypatch.setattr(cinemas_independants, "position", lambda a: appels.append(a) or (48.1, -1.6))

    def api(req):
        if "after" in req.url.params:
            return httpx.Response(200, json={"results": [_seance(**{"show.start": "2999-01-09T19:30:00Z"})]})
        return httpx.Response(200, json={"next": f"{cinemas_independants.API}?after=1", "results": [_seance(), _seance(), _seance(**{"cine.cp": "75005"})]})

    etat = {}
    evs, _ = cinemas_independants.collecter(etat, httpx.MockTransport(api))
    assert [e.date_debut for e in evs] == ["2999-01-08", "2999-01-09"]
    assert appels == ["1 rue du Test 35000 Rennes"] and all(e.precis for e in evs)
    with pytest.raises(RuntimeError, match="champs absents : showstart"):
        cinemas_independants.collecter({}, httpx.MockTransport(lambda _: httpx.Response(200, json={"results": [{"filmtitle": "A", "cinenom": "B", "cinecp": "35000"}]})))
