"""Matchs du Stade Rennais à domicile et dates de billetterie.

- calendrier : openfootball (domaine public), sans horaire tant que la Ligue ne l'a pas fixé ou qu'il n'est pas reporté ;
- dates de vente : articles et forum de Stade Rennais Online, lus par leurs flux publics ;
- corrections à la main : data/stade_rennais.json, qui prime sur tout.
Une date n'est retenue que si elle est écrite : sans annonce, l'appli dit « non annoncée ».
"""

from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from xml.etree import ElementTree
from zoneinfo import ZoneInfo

import httpx

from commun import (
    USER_AGENT,
    Event,
    HTMLParser,
    Site,
    aujourdhui,
    lire_dates,
    lire_heure,
    log,
    position,
    propre,
    sans_accents,
    textes,
)

NOM = "Stade Rennais"
BILLETTERIE = "https://billetterie.staderennais.com/"
CALENDRIER = "https://raw.githubusercontent.com/openfootball/football.json/master/{saison}/fr.1.json"
SRO = "https://www.stade-rennais-online.com"
FORUM = "https://forum.stade-rennais-online.com"
SUJET = "/viewtopic.php?id=417&action=new"
FLUX = "/spip.php?page=backend"
FLUX_FORUM = "/extern.php?action=feed&tid=417&type=rss"
STADE = "111 rue de Lorient 35000 Rennes"
MANUEL = Path(__file__).parent.parent.parent / "data" / "stade_rennais.json"
PARIS = ZoneInfo("Europe/Paris")
FRAIS_JOURS = 4  # un article plus ancien n'est plus une nouvelle

# nom openfootball -> (nom court, motif reconnu dans un titre sans accents)
CLUBS = {
    "Olympique de Marseille": ("Marseille", r"marseille|\bom\b"),
    "Paris Saint-Germain FC": ("PSG", r"psg|paris saint-germain|paris sg"),
    "Paris FC": ("Paris FC", r"paris fc"),
    "Racing Club de Lens": ("Lens", r"\blens\b"),
    "Olympique Lyonnais": ("Lyon", r"\blyon|\bol\b"),
    "RC Strasbourg Alsace": ("Strasbourg", r"strasbourg"),
    "Stade Brestois 29": ("Brest", r"\bbrest"),
    "AS Monaco FC": ("Monaco", r"monaco"),
    "OGC Nice": ("Nice", r"\bnice\b"),
    "Lille OSC": ("Lille", r"\blille|\blosc\b"),
    "Le Havre AC": ("Le Havre", r"havre|\bhac\b"),
    "Le Mans FC": ("Le Mans", r"\ble mans"),
    "ES Troyes AC": ("Troyes", r"troyes|estac"),
    "Angers SCO": ("Angers", r"angers"),
    "AJ Auxerre": ("Auxerre", r"auxerre"),
    "FC Lorient": ("Lorient", r"\blorient"),
    "Toulouse FC": ("Toulouse", r"toulouse|\btfc\b"),
}
BILLET = re.compile(r"billet|mise? en vente|places? en vente|vente des places|\bparcage|\bpacks?\b")
VENTE = re.compile(r"ouvr(?:e|ira|iront|iront|ent)\b|ouverture|mise?s? en vente|(?:sera|seront|sont) disponibles?|en vente")
PMR = re.compile(r"\bpmr\b|\bpsh\b|mobilite reduite|handicap")
SEMAINE = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
FORUM_OUVERT = re.compile(r"billett?erie[^.?!]{0,60}\b(?:est ouverte|ouvre|ouvrira|vient d'ouvrir)\b[^?]{0,80}(?:[.!]|$)")


@dataclass
class Article:
    titre: str
    url: str
    jour: date
    texte: str = ""


def saison(auj: date) -> str:
    a = auj.year if auj.month >= 7 else auj.year - 1
    return f"{a}-{(a + 1) % 100:02d}"


# ------------------------------------------------------------------------------ flux


def lire_flux(xml: str) -> list[Article]:
    arts = []
    for it in ElementTree.fromstring(xml.strip()).iter():
        if it.tag.rsplit("}", 1)[-1] != "item":
            continue
        c = {x.tag.rsplit("}", 1)[-1]: (x.text or "").strip() for x in it}
        brut = c.get("date") or c.get("pubDate") or ""
        try:
            d = parsedate_to_datetime(brut) if "," in brut else datetime.fromisoformat(brut.replace("Z", "+00:00"))
        except (ValueError, TypeError):
            continue
        if c.get("title") and c.get("link", "").startswith("https://"):
            corps = HTMLParser(c.get("description") or "").body
            arts.append(Article(propre(c["title"]), c["link"], (d.astimezone(PARIS) if d.tzinfo else d).date(), propre(corps.text(separator=" ")) if corps else ""))
    return arts


def texte_article(doc: HTMLParser) -> str:
    """Le corps de l'article seul : entre son titre et les commentaires."""
    h1 = doc.css_first("h1")
    if not h1 or not doc.body:
        return ""
    t, titre = textes(doc.body), propre(h1.text(separator=" "))
    debut = next((i for i, x in enumerate(t) if x == titre), 0)
    fin = next((i for i in range(debut + 1, len(t)) if re.search(r"commentaire|^a la une|^sur le forum", sans_accents(t[i]))), len(t))
    return " ".join(t[debut:fin])


# ----------------------------------------------------------------------- dates de vente


def moment(texte: str, publie: date) -> tuple[str, str | None] | None:
    """Premier jour cité : « 24 janvier à 14h », ou « ce vendredi à 14h » compté depuis la publication."""
    t = sans_accents(texte)
    jours = [(m.start(), m[0]) for m in re.finditer(r"\b(?:" + "|".join(SEMAINE) + r"|demain|aujourd'hui)\b", t)]
    dates = re.search(r"\b\d{1,2}(?:er)?\s+(?:janv|fevr?|mars|avr|mai|juin|juil|aout|sept|oct|nov|dec)[a-z]*\.?(?:\s+20\d\d)?", t)
    if dates and (not jours or dates.start() <= jours[0][0] + 14):
        lues = lire_dates(dates[0], publie)
        if not lues:
            return None
        return lues[0], lire_heure(t[dates.end() : dates.end() + 40])
    if not jours:
        return None
    pos, mot = jours[0]
    ecart = {"demain": 1, "aujourd'hui": 0}.get(mot)
    if ecart is None:
        ecart = (SEMAINE.index(mot) - publie.weekday()) % 7
    return (publie + timedelta(days=ecart)).isoformat(), lire_heure(t[pos : pos + 50])


def dates_vente(texte: str, publie: date, match: str) -> dict:
    """{vente, vente_heure, abonnes, abonnes_heure, pmr, pmr_heure} trouvés dans un article ; la date du match est écartée."""
    sortie: dict = {}
    for phrase in re.split(r"(?<=[.!?])\s+|\s+;\s+", texte):
        p = sans_accents(phrase)
        v = VENTE.search(p)
        if not v:
            continue
        m = moment(phrase[v.end() :], publie) or moment(phrase[: v.start()], publie)
        if not m or not publie.isoformat() <= m[0] < match:
            continue
        quoi = "pmr" if PMR.search(p) and "tarif reduit" not in p else "abonnes" if "abonne" in p and "grand public" not in p else "vente"
        if quoi not in sortie:
            sortie[quoi], sortie[f"{quoi}_heure"] = m
    return {k: x for k, x in sortie.items() if x}


def adversaire(titre: str) -> str | None:
    """« Stade rennais - Lens : … » -> « Lens » ; None pour un déplacement."""
    m = re.match(r".*?\b(?:stade rennais|rennes|srfc)\s*[-–/]\s*(.{2,40})", sans_accents(titre))
    return next((court for court, rx in CLUBS.values() if re.match(rx, m[1])), None) if m else None


# --------------------------------------------------------------------------- calendrier


def matchs(calendrier: dict, nom_saison: str) -> dict[str, Event]:
    sortie = {}
    for m in calendrier.get("matches", []):
        if not str(m.get("team1", "")).startswith("Stade Rennais"):
            continue
        court = CLUBS.get(m["team2"], (propre(m["team2"]), ""))[0]
        sortie[court] = Event(
            key=f"{NOM}|{nom_saison}|{court}",  # sans la date : un match déplacé garde ses favoris
            url=BILLETTERIE,
            titre=f"Stade Rennais - {court}",
            date_debut=m["date"],
            heure=m.get("time"),
            lieu="Roazhon Park",
            ville="Rennes",
            departement="35",
            categorie_source="Stade Rennais",
            billetterie={},
        )
    return sortie


def collecter(etat: dict) -> tuple[list[Event], dict]:
    auj = aujourdhui()
    nom_saison = saison(auj)
    r = httpx.get(CALENDRIER.format(saison=nom_saison), headers={"User-Agent": USER_AGENT}, timeout=30)
    r.raise_for_status()
    prevus = matchs(r.json(), nom_saison)
    connus: dict[str, dict] = etat.setdefault("ventes", {}).setdefault(nom_saison, {})
    lus: list[str] = etat.setdefault("lus", [])
    annonces: list[Article] = []

    erreur = None
    try:
        site = Site(SRO)
        for a in lire_flux(site.texte(FLUX)):
            if a.url in lus or not BILLET.search(sans_accents(f"{a.titre} {a.texte}")):
                continue
            court = adversaire(a.titre)
            dates: dict = {}
            if court in prevus:
                dates = dates_vente(f"{a.titre}. {texte_article(site.page(a.url)) or a.texte}", a.jour, prevus[court].date_debut)
                connus[court] = {**connus.get(court, {}), **dates, **({"source": a.url} if dates else {})}
            lus.append(a.url)
            # une date trouvée a sa propre alerte ; sinon on signale l'article s'il parle de billets dès le titre
            if not dates and BILLET.search(sans_accents(a.titre)) and (auj - a.jour).days <= FRAIS_JOURS:
                annonces.append(a)
    except Exception as exc:  # le calendrier reste affiché, la panne est signalée dans Paramètres
        erreur = f"annonces de billetterie non lues : {str(exc).splitlines()[0][:150] if str(exc) else type(exc).__name__}"
    try:
        for a in lire_flux(Site(FORUM).texte(FLUX_FORUM)):
            if a.url not in lus and (auj - a.jour).days <= FRAIS_JOURS and FORUM_OUVERT.search(sans_accents(a.texte)):
                lus.append(a.url)
                # ni pseudo ni message repris : seulement le signalement et le lien
                annonces.append(Article("ouverture signalée par un supporter, à vérifier", FORUM + SUJET, a.jour))
    except Exception as exc:  # le forum est un complément
        log.warning("%s, forum : %s", NOM, exc)
    etat["lus"] = lus[-200:]

    manuel = json.loads(MANUEL.read_text(encoding="utf-8")).get(nom_saison, {})
    if not etat.get("stade"):
        etat["stade"] = position(STADE)
    for court, e in prevus.items():
        main = manuel.get(court, {})
        e.date_debut, e.heure = main.get("date") or e.date_debut, main.get("heure") or e.heure
        e.a_confirmer = not e.heure
        e.billetterie = {**connus.get(court, {}), **{k: main[k] for k in ("vente", "vente_heure", "pmr", "pmr_heure", "abonnes", "abonnes_heure") if main.get(k)}}
        if etat["stade"]:
            e.lat, e.lon = etat["stade"]
            e.precis = True
    return list(prevus.values()), {"annonces": [{k: str(v) for k, v in asdict(a).items() if k != "texte"} for a in annonces], "erreur": erreur}
