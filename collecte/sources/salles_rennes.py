"""Agendas officiels des grandes salles de Rennes et alentours : Le Liberté / L'Étage, Antipode, TNB, Opéra, Ubu, Grand Logis (Bruz), L'EMC2 (Saint-Grégoire)."""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import date

import httpx
from selectolax.lexbor import LexborHTMLParser as HTMLParser
from selectolax.lexbor import LexborNode as Node

from commun import (
    LIBELLES,
    RE_DATE,
    Event,
    Site,
    aujourdhui,
    canon,
    cartes,
    joli,
    json_ld,
    lire_dates,
    lire_heure,
    lire_prix,
    lire_statut,
    log,
    position,
    propre,
    sans_accents,
    textes,
)

LIBERTE, ANTIPODE, TNB, OPERA, UBU, LOGIS, EMC2 = "Le Liberté", "Antipode", "TNB", "Opéra de Rennes", "Ubu", "Le Grand Logis", "L'EMC2"
ADRESSES = {
    LIBERTE: "1 esplanade du Général de Gaulle 35000 Rennes",
    ANTIPODE: "75 avenue Jules Maniez 35000 Rennes",
    TNB: "1 rue Saint-Hélier 35000 Rennes",
    OPERA: "place de la Mairie 35000 Rennes",
    UBU: "1 rue Saint-Hélier 35000 Rennes",
    LOGIS: "10 avenue du Général de Gaulle 35170 Bruz",
    EMC2: "rue Simone Veil 35760 Saint-Grégoire",
}
MAX_DATES = 12  # au-delà, une seule fiche


@dataclass
class Salle:
    NOM: str
    collecter: Callable[[dict], tuple[list[Event], dict]]


def heure_utile(texte: str) -> str | None:
    """« 00:00 » veut dire heure inconnue, ou nuit du jour affiché au lendemain : on ne l'affiche pas."""
    h = lire_heure(texte.replace("H", "h"))
    return None if h == "00:00" else h


def txt(n: Node | HTMLParser, css: str) -> str:
    x = n.css_first(css)
    return propre(x.text(separator=" ")) if x else ""


def lien(n: Node, base: str) -> str:
    h = n.attributes.get("href") or ""
    return h if h.startswith("http") else base + h


def evenement(nom: str, url: str, titre: str, dates: tuple[str, str | None], **x) -> Event:
    champs = {"lieu": nom, "ville": "Rennes", "departement": "35", **x}
    return Event(key=f"{nom}|{url}|{dates[0]}", url=url, titre=joli(titre), date_debut=dates[0], date_fin=dates[1], **champs)


def situer(evs: list[Event], etat: dict) -> list[Event]:
    """Place chaque événement à l'adresse exacte de sa salle (adresse cherchée une seule fois)."""
    cache = etat.setdefault("positions", {})
    for e in evs:
        salle = LIBERTE if e.lieu == "L'Étage" else e.lieu or ""
        if salle not in ADRESSES:
            continue
        if not cache.get(salle):
            try:
                cache[salle] = position(ADRESSES[salle])
            except httpx.HTTPError as exc:
                log.debug("position %s : %s", salle, exc)
                break
        if p := cache.get(salle):
            e.lat, e.lon, e.precis = p[0], p[1], True
    return evs


def completer(site: Site, evs: list[Event], etat: dict, lire: Callable[[HTMLParser], dict]) -> dict[str, dict]:
    """Lit une seule fois la page de chaque événement ; relue si ses dates changent."""
    cache: dict[str, dict] = etat.setdefault("details", {})
    sig = {e.url: " ".join(sorted(f"{x.date_debut}{x.date_fin or ''}" for x in evs if x.url == e.url)) for e in evs}
    for url, s in sig.items():
        if cache.get(url, {}).get("sig") == s:
            continue
        try:
            cache[url] = {**lire(site.page(url)), "sig": s}
        except Exception as exc:
            log.debug("détail %s : %s", url, exc)
    etat["details"] = {u: d for u, d in cache.items() if u in sig}
    return etat["details"]


def pages(site: Site, adresse: Callable[[int], str], lire: Callable[[HTMLParser], list[Event]], premiere: int, maxi: int) -> list[Event]:
    """Suit une liste paginée jusqu'à une page vide, absente ou déjà vue."""
    evs: dict[str, Event] = {}
    for n in range(premiere, premiere + maxi):
        try:
            neufs = [e for e in lire(site.page(adresse(n))) if e.key not in evs]
        except httpx.HTTPError:
            if n == premiere:
                raise
            break
        if not neufs:
            break
        evs.update({e.key: e for e in neufs})
    return list(evs.values())


# ------------------------------------------------------------------ Le Liberté / L'Étage


def liberte_liste(doc: HTMLParser) -> list[Event]:
    evs = []
    for a in doc.css("article[salle]"):
        ancre, titre = a.css_first("a.link[href]"), txt(a, ".informations .titre")
        if not ancre or not titre:
            continue
        for d in a.css(".informations .dates > div"):
            t = propre(d.text(separator=" "))
            if dates := lire_dates(t):
                statut = lire_statut(t) if lire_statut(t) != "inconnu" else lire_statut(txt(a, ".links"))
                evs.append(
                    evenement(
                        LIBERTE,
                        lien(ancre, "https://leliberte.fr"),
                        titre,
                        dates,
                        lieu="L'Étage" if a.attributes.get("salle") == "letage" else LIBERTE,
                        heure=heure_utile(t),
                        statut=statut,
                    )
                )
    return evs


STYLES = r"Concert|Danse|Festival|Grand spectacle|Humour|Jeune Public|Théâtre"


def liberte_detail(doc: HTMLParser) -> dict:
    prix = lire_prix(" ".join(propre(p.text(separator=" ")) for p in doc.css(".tarif .price")))
    return {"cat": " | ".join(re.findall(STYLES, txt(doc, ".titre .cat"))), "prix": prix}


def liberte(etat: dict) -> tuple[list[Event], dict]:
    site = Site("https://leliberte.fr")
    evs = pages(site, lambda n: "/spectacles/" if n == 1 else f"/spectacles/page/{n}/", liberte_liste, 1, 20)
    details = completer(site, evs, etat, liberte_detail)
    for e in evs:
        d = details.get(e.url, {})
        e.categorie_source, e.prix = d.get("cat") or None, d.get("prix")
    return situer(evs, etat), {}


# ----------------------------------------------------------------------------- Antipode


def antipode_liste(doc: HTMLParser) -> list[Event]:
    evs = []
    for a in doc.css("a.mosaique-evt-item[href]"):
        blocs = [propre(b.text(separator=" ")) for b in a.css(".mosaique-evt-date-block")]
        dates = lire_dates(" au ".join(blocs))
        titre = txt(a, ".mosaique-evt-titre")
        if not dates or not titre:
            continue
        etiquettes = [propre(x.text()) for x in a.css(".mosaique-evt-type span, .mosaique-evt-etiquette")]
        tout = " | ".join(etiquettes)
        evs.append(
            evenement(
                ANTIPODE,
                lien(a, "https://antipode-rennes.fr"),
                titre,
                dates,
                lieu=None if "Hors les murs" in etiquettes else ANTIPODE,
                categorie_source=tout or None,
                prix=lire_prix(tout),
                statut=lire_statut(tout),
            )
        )
    return evs


def antipode_detail(doc: HTMLParser) -> dict:
    debut = next((str(x.get("startDate")) for x in json_ld(doc) if x.get("@type") == "Event"), "")
    tarifs = [x for x in textes(doc.body) if x.startswith("Tarif") and "+" not in x] if doc.body else []
    return {"heure": heure_utile(debut[11:16]), "prix": lire_prix(" ; ".join(tarifs))}


def antipode(etat: dict) -> tuple[list[Event], dict]:
    site = Site("https://antipode-rennes.fr")
    evs = antipode_liste(site.page("/agenda"))
    details = completer(site, evs, etat, antipode_detail)
    for e in evs:
        d = details.get(e.url, {})
        e.heure, e.prix = d.get("heure"), e.prix or d.get("prix")
    return situer(evs, etat), {}


# ---------------------------------------------------------------------------------- TNB

ABREGES = {"jan": "janvier", "fev": "fevrier", "mar": "mars", "sep": "septembre", "aou": "aout"}
JOURS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"]


def tnb_dates(texte: str) -> tuple[tuple[str, str | None], str | None] | None:
    """« 28 — 30 jan 2027 », « 29 jan — 05 fév 2027 », « Ven 12 mar — 20h30 » (sans année)."""
    t = re.sub(r"(\d)\s+(jan|fev|mar|sep|aou)\b", lambda m: f"{m[1]} {ABREGES[m[2]]}", sans_accents(texte))
    gauche, _, droite = (x.strip() for x in re.sub(r"[—–]", "—", t).partition("—"))
    heure = heure_utile(droite) if re.fullmatch(r"\d{1,2}\s?[h:]\s?\d{0,2}", droite) else None
    dates = lire_dates(gauche if heure or not droite else f"{gauche} au {droite}")
    if not dates:
        return None
    # sans année, le jour de la semaine dit si la date est encore à venir ou déjà passée
    j = re.match(r"(lun|mar|mer|jeu|ven|sam|dim)\b", gauche)
    if j and not re.search(r"20\d\d", t) and JOURS[date.fromisoformat(dates[0]).weekday()] != j[1]:
        return None
    return dates, heure


def tnb_liste(doc: HTMLParser) -> list[Event]:
    evs = []
    for a in doc.css("a.preview[href]"):
        lu, titre = tnb_dates(txt(a, ".date")), txt(a, ".title")
        if not lu or not titre or "cinema" in (a.attributes.get("href") or ""):
            continue
        genre = " | ".join(propre(g.text()) for g in a.css(".genres .genre"))
        sous = joli(txt(a, ".subtitle"))
        evs.append(
            evenement(TNB, lien(a, "https://www.t-n-b.fr"), titre, lu[0], heure=lu[1], categorie_source=genre or "Spectacle", description=sous or None, statut=lire_statut(txt(a, ".booking")))
        )
    return evs


def tnb(etat: dict) -> tuple[list[Event], dict]:
    site = Site("https://www.t-n-b.fr")
    evs = pages(site, lambda n: "/programmation?subsections=spectacles" + (f"&page={n}" if n > 1 else ""), tnb_liste, 1, 10)
    log.info("TNB : %d page(s) lues", site.pages)
    return situer(evs, etat), {}


# -------------------------------------------------------------------------------- Opéra


def dates_listees(texte: str, auj: date | None = None) -> list[tuple[str, str | None]]:
    """« 6, 11 février et 13, 15 mai 2027 » -> quatre dates ; « du 6 au 14 février 2027 » -> une période."""
    t = sans_accents(texte)
    if re.search(r"\bdu\b.*\bau\b", t):
        d = lire_dates(t, auj)
        return [d] if d else []
    annee = m[-1] if (m := re.findall(r"\b20\d\d\b", t)) else ""
    # « 9 et 19 juin » -> « 9 juin 19 juin »
    while (n := re.sub(r"\b(\d{1,2})\s*(?:,|et|&)\s*(\d{1,2})\s+([a-z]{3,9})\b", r"\1 \3 \2 \3", t)) != t:
        t = n
    lus = [lire_dates(f"{x[0]} {x[1]} {x[2] or annee}", auj) for x in RE_DATE.findall(t)]
    return sorted({x for x in lus if x})


def opera_liste(doc: HTMLParser) -> list[Event]:
    evs = []
    for a in doc.css("article.node--type-event"):
        ancre, corps = a.css_first(".readmore a[href]"), a.css_first(".field--name-body .field-item")
        titre = txt(a, ".node-title")
        if not ancre or not corps or not titre:
            continue
        lignes = [propre(p.text(separator=" ")) for p in corps.css("p")] or textes(corps)
        ligne = next((x for x in lignes if lire_dates(x)), "")
        lieu, ville = OPERA, "Rennes"
        if any("hors les murs" in x.lower() for x in lignes):
            lieu, _, v = (x.strip() for x in txt(corps, "strong").rpartition(","))
            lieu, ville = (lieu or v), (v if lieu else "Rennes")
        cat = txt(a, ".field--name-field-categories .field-item")
        for d in dates_listees(ligne)[:MAX_DATES]:
            evs.append(
                evenement(
                    OPERA,
                    lien(ancre, "https://www.opera-rennes.fr"),
                    titre,
                    d,
                    lieu=lieu or None,
                    ville=ville,
                    departement="35" if ville == "Rennes" else None,
                    heure=heure_utile(ligne),
                    categorie_source="Concert | Musique classique" if cat == "Concert" else cat or None,
                    statut=lire_statut(" ".join(lignes)),
                )
            )
    return evs


def opera(etat: dict) -> tuple[list[Event], dict]:
    site = Site("https://www.opera-rennes.fr")
    return situer(pages(site, lambda n: f"/fr/programmation?page={n}", opera_liste, 0, 15), etat), {}


# ---------------------------------------------------------------------------------- Ubu
# L'agenda vient du site des Trans Musicales, qui gère la salle : ubu-rennes.com affiche des pages piratées (déc. 2026).

RE_UBU = re.compile(r"lestrans\.com/agenda-ubu/[a-z0-9%-]+/?$", re.I)
LIEUX_UBU = {"ubu": UBU, "antipode": ANTIPODE, "tnb": TNB, "theatre national": TNB, "liberte": LIBERTE, "opera": OPERA}


def ubu_liste(doc: HTMLParser) -> list[tuple[str, str]]:
    """Une carte : jour, date, horaire, « … présente », titre, sous-titre, « Tickets »."""
    sortie = []
    for url, bloc in cartes(doc, RE_UBU, "https://www.lestrans.com"):
        t = [x for x in textes(bloc) if x != "Tickets"]
        i = next((k for k, x in enumerate(t) if re.search(r"\bpresent(e|ent)\b", sans_accents(x))), None)
        if i is None:
            i = next((k for k, x in enumerate(t) if re.match(r"\d{1,2}H", x)), None)
        if i is not None and i + 1 < len(t):
            sortie.append((url, t[i + 1]))
    return sortie


def ubu_detail(doc: HTMLParser) -> dict:
    lieu = txt(doc, "#lieuagenda")
    connu = next((v for k, v in LIEUX_UBU.items() if re.search(rf"\b{k}\b", sans_accents(lieu))), None)
    dates = lire_dates(txt(doc, "#infosagenda #date") or txt(doc, "#date"))
    return {"dates": dates, "heure": heure_utile(txt(doc, "#heurevt")), "prix": lire_prix(txt(doc, "#tarifs")), "lieu": connu or lieu or None}


def ubu(etat: dict) -> tuple[list[Event], dict]:
    site = Site("https://www.lestrans.com")
    evs = []
    for url, titre in ubu_liste(site.page("/saison-ubu/agenda_ubu/")):
        try:
            d = ubu_detail(site.page(url))
        except Exception as exc:
            log.debug("détail %s : %s", url, exc)
            continue
        if d["dates"]:
            cat = "Rencontre" if sans_accents(titre).startswith("presentation") else "Concert"
            evs.append(evenement(UBU, url, titre, d["dates"], lieu=d["lieu"], heure=d["heure"], prix=d["prix"], categorie_source=cat))
    return situer(evs, etat), {}


# ------------------------------------------------------------------ Le Grand Logis (Bruz)


def logis_liste(doc: HTMLParser) -> list[Event]:
    evs = []
    for a in doc.css("a.listSpectacle__item[href]"):
        dates, titre = lire_dates(txt(a, ".dateBloc")), txt(a, ".listSpectacle__item__title span")
        if not dates or not titre:
            continue
        # genre libre : « jazz manouche / swing », « magie / Musique »
        genre = txt(a, ".listSpectacle__item__title small")
        connus = [x.strip() for x in genre.split("/") if canon(x) in LIBELLES]
        musique = re.search(r"jazz|rock|folk|soul|pop|blues|chanson|musique|swing|concert|funk|electro", sans_accents(genre))
        evs.append(
            evenement(
                LOGIS,
                lien(a, "https://legrandlogis-bruz.fr"),
                titre,
                dates,
                ville="Bruz",
                heure=heure_utile(txt(a, ".dateBloc__item__hour")),
                categorie_source=" | ".join(connus) or ("Concert" if musique else "Spectacle"),
                description=genre or None,
                statut=lire_statut(" ".join(textes(a))),
            )
        )
    return evs


def logis(etat: dict) -> tuple[list[Event], dict]:
    return situer(logis_liste(Site("https://legrandlogis-bruz.fr").page("/programmation/")), etat), {}


# ------------------------------------------------------------- L'EMC2 (Saint-Grégoire)

EMC2_LIEN = re.compile(r"lemc2\.com/agenda/[^/?#]+/?$")
EMC2_GENRES = {"jeunesse": "Spectacle | Jeune public", "mentalisme": "Spectacle", "magieillusion": "Spectacle", "comediemusicale": "Comédie musicale"}


def emc2_liste(doc: HTMLParser) -> list[Event]:
    """Une carte = un lien « [Événement complet] genre TITRE date - heure » ; un report est un second lien posé à côté."""
    evs = []
    for a in doc.css("a[href]"):
        url, h = lien(a, "https://www.lemc2.com"), a.css_first("h1, h2, h3, h4")
        titre = propre(h.text(separator=" ")) if h else ""
        if not titre or not EMC2_LIEN.search(url):
            continue
        avant, _, apres = " ".join(textes(a)).partition(titre)
        dates = lire_dates(apres)
        if not dates:
            continue
        # la mention « complet » peut être un texte, une image ou un attribut
        alts = " ".join((x.attributes.get(k) or "") for x in [a, *a.css("[alt], [aria-label], [title]")] for k in ("alt", "aria-label", "title"))
        mention = lire_statut(f"{avant} {alts.replace(titre, ' ')}")
        voisins = a.parent.css("a[href]") if a.parent else []
        if sum(bool(x.css_first("h1, h2, h3, h4")) for x in voisins) == 1 and any("report" in sans_accents(x.text()) for x in voisins if not x.css_first("h1, h2, h3, h4")):
            mention = "reporte"
        genre = propre(re.sub(r"[ée]v[ée]nement\s+(complet|annul[ée]+|report[ée]+)", " ", avant, flags=re.I))
        evs.append(evenement(EMC2, url, titre, dates, ville="Saint-Grégoire", heure=heure_utile(apres), categorie_source=EMC2_GENRES.get(canon(genre), genre) or "Spectacle", statut=mention))
    return evs


def emc2(etat: dict) -> tuple[list[Event], dict]:
    site = Site("https://www.lemc2.com")
    for _ in range(2):  # la page arrive parfois sans ses cartes : on la redemande une fois
        doc = site.page("/agenda/")
        if evs := emc2_liste(doc):
            break
    if not evs:  # dit ce qui a été reçu : page d'attente du site, ou structure modifiée
        raise RuntimeError(f"aucune carte lue ; page « {txt(doc, 'title')} », {len(doc.html or '')} caractères, {len(doc.css('a.related-card'))} cartes, textes {textes(doc.body)[:12] if doc.body else []}")
    return situer(evs, etat), {}


def sans_doublon(lire: Callable[[dict], tuple[list[Event], dict]]) -> Callable[[dict], tuple[list[Event], dict]]:
    """Deux séances le même jour gardent deux clés ; une même fiche lue deux fois n'en garde qu'une."""

    def f(etat: dict) -> tuple[list[Event], dict]:
        evs, infos = lire(etat)
        vus: dict[str, Event] = {}
        for e in evs:
            if e.key in vus and vus[e.key].heure != e.heure:
                e = replace(e, key=f"{e.key}T{e.heure or ''}")
            vus.setdefault(e.key, e)
        auj = aujourdhui().isoformat()
        return [e for e in vus.values() if (e.date_fin or e.date_debut) >= auj], infos

    return f


SALLES = [Salle(n, sans_doublon(f)) for n, f in ((LIBERTE, liberte), (ANTIPODE, antipode), (TNB, tnb), (OPERA, opera), (UBU, ubu), (LOGIS, logis), (EMC2, emc2))]
