"""Outils partagés par les sources : requêtes polies, robots.txt, dates en français, cartes d'événements."""

from __future__ import annotations

import json
import logging
import re
import time
import unicodedata
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from zoneinfo import ZoneInfo

import httpx
from selectolax.lexbor import LexborHTMLParser as HTMLParser
from selectolax.lexbor import LexborNode as Node

log = logging.getLogger("veille")

AGENT = "ta-prochaine-sortie"
USER_AGENT = f"{AGENT}/1.0 (+https://ta-prochaine-sortie.vercel.app/mentions-legales)"
TAXONOMIE = json.loads((Path(__file__).parent.parent / "data" / "taxonomie.json").read_text(encoding="utf-8"))


@dataclass
class Event:
    key: str
    url: str
    titre: str
    date_debut: str
    date_fin: str | None = None
    heure: str | None = None
    artistes: list[str] = field(default_factory=list)
    lieu: str | None = None
    ville: str | None = None
    departement: str | None = None
    lat: float | None = None
    lon: float | None = None
    precis: bool = False
    festival: str | None = None
    categorie_source: str | None = None
    description: str | None = None
    prix: dict | None = None
    statut: str = "inconnu"
    permanent: bool = False
    a_confirmer: bool = False
    billetterie: dict | None = None


class Interdit(Exception):
    """robots.txt interdit cette adresse."""


# ------------------------------------------------------------------------ robots.txt


class Robots:
    """Lecture de robots.txt avec jokers (* et $), que urllib.robotparser ne gère pas."""

    def __init__(self, texte: str) -> None:
        groupes: list[tuple[list[str], list[tuple[bool, str]], list[float]]] = []
        entete = False
        for ligne in texte.splitlines():
            cle, _, val = ligne.split("#")[0].partition(":")
            cle, val = cle.strip().lower(), val.strip()
            if cle == "user-agent":
                if not entete:
                    groupes.append(([], [], []))
                groupes[-1][0].append(val.lower())
                entete = True
                continue
            if cle in ("allow", "disallow", "crawl-delay") and groupes:
                entete = False
                if cle == "crawl-delay":
                    if re.fullmatch(r"\d+(\.\d+)?", val):
                        groupes[-1][2].append(float(val))
                elif val:
                    groupes[-1][1].append((cle == "allow", val))
        moi = [g for g in groupes if AGENT in g[0]] or [g for g in groupes if "*" in g[0]]
        self.regles = [r for g in moi for r in g[1]]
        self.delai = max((d for g in moi for d in g[2]), default=0.0)

    def autorise(self, url: str) -> bool:
        u = urlsplit(url)
        chemin = (u.path or "/") + (f"?{u.query}" if u.query else "")
        meilleur = (-1, True)
        for permis, motif in self.regles:
            fin = motif.endswith("$")
            rx = re.escape(motif.rstrip("$")).replace(r"\*", ".*") + ("$" if fin else "")
            if re.match(rx, chemin):
                meilleur = max(meilleur, (len(motif), permis))
        return meilleur[1]


# --------------------------------------------------------------------------- requêtes


class Site:
    """Client d'un site : respecte robots.txt, attend entre deux pages, réessaie une fois."""

    def __init__(self, base: str, pause: float = 1.5, transport: httpx.BaseTransport | None = None) -> None:
        self.base = base
        self.http = httpx.Client(
            headers={"User-Agent": USER_AGENT, "Accept-Language": "fr-FR,fr;q=0.9"},
            follow_redirects=True,
            timeout=30,
            transport=transport,
        )
        r = self.http.get(urljoin(base, "/robots.txt"))
        if r.status_code >= 500 or r.status_code in (401, 403):
            raise Interdit(f"{base} : robots.txt inaccessible (HTTP {r.status_code}), collecte annulée")
        self.robots = Robots(r.text if r.status_code == 200 else "")
        self.pause = max(pause, self.robots.delai)
        self.dernier = time.monotonic()
        self.pages = 0

    def page(self, url: str) -> HTMLParser:
        return HTMLParser(self.texte(url))

    def texte(self, url: str) -> str:
        url = urljoin(self.base, url)
        if not self.robots.autorise(url):
            raise Interdit(url)
        for essai in (1, 2):
            time.sleep(max(0.0, self.dernier + self.pause * essai - time.monotonic()))
            try:
                r = self.http.get(url)
                self.dernier = time.monotonic()
                if r.status_code == 429 or r.status_code >= 500:
                    raise httpx.HTTPStatusError(f"HTTP {r.status_code}", request=r.request, response=r)
                if r.status_code in (401, 403):
                    raise Interdit(f"{url} : le site refuse le robot (HTTP {r.status_code})")
                r.raise_for_status()
                self.pages += 1
                return r.text
            except httpx.HTTPStatusError as exc:
                if essai == 2 or exc.response.status_code < 429:
                    raise
            except httpx.TransportError:
                self.dernier = time.monotonic()
                if essai == 2:
                    raise
            time.sleep(5)
        raise AssertionError


# ------------------------------------------------------------------------------ textes


def sans_accents(t: str) -> str:
    t = unicodedata.normalize("NFD", t.replace("’", "'").replace("œ", "oe"))
    return "".join(c for c in t if unicodedata.category(c) != "Mn").lower()


def propre(t: str | None) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[\ue000-\uf8ff]", "", t or "")).strip()


def canon(t: str) -> str:
    return re.sub(r"[^a-z0-9]", "", sans_accents(t))


GENRES = {canon(k) for k, v in TAXONOMIE["libelles"].items() if v.get("s") or k in ("humour", "theatre", "ballet / danse", "danse", "comedie musicale", "jeune public", "cirque")}
LIBELLES = {canon(k) for k in TAXONOMIE["libelles"]}
PETITS = {"de", "du", "des", "la", "le", "les", "et", "a", "à", "au", "aux", "en", "sur", "of", "the", "and", "d", "l"}


def joli(t: str) -> str:
    """« FESTIVAL LES VIEILLES CHARRUES » -> « Festival les Vieilles Charrues » ; laisse le reste tel quel."""
    t = propre(t)
    if not t or t != t.upper() or len(t) <= 3:
        return t
    mots = re.split(r"([\s/'(-]+)", t.lower())
    return "".join(m if i and m in PETITS else m[:1].upper() + m[1:] for i, m in enumerate(mots))


def textes(n: Node) -> list[str]:
    """Textes visibles d'un bloc, dans l'ordre, un par nœud."""
    sortie = []
    for x in n.traverse(include_text=True):
        if x.tag == "-text" and (p := x.parent) is not None and p.tag not in ("script", "style", "noscript"):
            t = propre(x.text(deep=False))
            if t and re.search(r"\w", t):
                sortie.append(t)
    return sortie


def cartes(doc: HTMLParser, motif: re.Pattern[str], base: str) -> Iterator[tuple[str, Node]]:
    """Trouve les cartes d'événements sans dépendre des classes CSS : on part de chaque lien d'événement
    et on remonte tant que le bloc ne contient que ce lien-là."""
    vus = set()
    for a in doc.css("a[href]"):
        url = urljoin(base, a.attributes.get("href") or "").split("#")[0]
        if not motif.search(url) or url in vus:
            continue
        vus.add(url)
        bloc = a
        while (p := bloc.parent) is not None and p.tag not in ("body", "main", "html"):
            autres = {urljoin(base, x.attributes.get("href") or "").split("#")[0] for x in p.css("a[href]")}
            if any(motif.search(u) and u != url for u in autres):
                break
            bloc = p
        yield url, bloc


def titre_de(bloc: Node, motif: re.Pattern[str], base: str) -> str:
    for h in bloc.css("h1, h2, h3, h4, h5"):
        if t := propre(h.text(separator=" ")):
            return t
    liens = [propre(a.text(separator=" ")) for a in bloc.css("a[href]") if motif.search(urljoin(base, a.attributes.get("href") or ""))]
    liens += [a.attributes.get("title") or "" for a in bloc.css("a[title]")]
    return max((t for t in liens if len(t) < 200), key=len, default="")


def json_ld(doc: HTMLParser) -> Iterator[dict]:
    for s in doc.css('script[type="application/ld+json"]'):
        try:
            pile = [json.loads(s.text())]
        except ValueError:
            continue
        while pile:
            x = pile.pop()
            if isinstance(x, list):
                pile += x
            elif isinstance(x, dict):
                yield x
                pile += [v for k, v in x.items() if k in ("@graph", "itemListElement", "item")]


def position(adresse: str) -> tuple[float, float] | None:
    """Coordonnées d'une adresse postale (Base Adresse Nationale), None si elle n'est pas trouvée avec certitude."""
    r = httpx.get("https://data.geopf.fr/geocodage/search", params={"q": adresse, "limit": 1}, headers={"User-Agent": USER_AGENT}, timeout=15)
    r.raise_for_status()
    f = r.json().get("features") or []
    if not f or f[0]["properties"].get("score", 0) < 0.6 or f[0]["properties"].get("type") == "municipality":
        return None
    lon, lat = f[0]["geometry"]["coordinates"]
    return lat, lon


# ------------------------------------------------------------------------------- dates

MOIS = {"janv": 1, "fevr": 2, "fev": 2, "mars": 3, "avr": 4, "mai": 5, "juin": 6, "juil": 7, "aout": 8, "sept": 9, "oct": 10, "nov": 11, "dec": 12}
_M = r"(janv(?:ier)?|fevr?(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|aout|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|dec(?:embre)?)\b\.?"
_J = r"(?:(?:lun|mar|mer|jeu|ven|sam|dim)[a-z]*\.?\s+)?"
RE_DATE = re.compile(rf"\b(\d{{1,2}})(?:er)?\s+{_M}(?:\s+(20\d\d))?")
RE_PAIRE = re.compile(rf"\b(\d{{1,2}})(?:er)?\s+(?:au|et|-|&)\s+{_J}(\d{{1,2}})(?:er)?\s+{_M}(?:\s+(20\d\d))?")
RE_HEURE = re.compile(r"\b([01]?\d|2[0-3])\s?(?:h|:)\s?([0-5]\d)?\b")


def aujourdhui() -> date:
    return datetime.now(ZoneInfo("Europe/Paris")).date()


def _mois(m: str) -> int:
    return next(v for k, v in MOIS.items() if m.startswith(k))


def _faire(a: int, m: int, j: int) -> date | None:
    try:
        return date(a, m, j)
    except ValueError:
        return None


def lire_dates(texte: str, auj: date | None = None) -> tuple[str, str | None] | None:
    """Première date et dernière date d'un texte français, année déduite si elle manque."""
    auj = auj or aujourdhui()
    t = sans_accents(texte)
    if re.search(r"aujourd'hui|\bce soir\b", t):
        return auj.isoformat(), None
    if re.search(r"\bdemain\b", t):
        return (auj + timedelta(days=1)).isoformat(), None
    brutes = [(int(j), _mois(m), int(a) if a else None) for j, m, a in RE_DATE.findall(t)]
    brutes += [(int(j1), _mois(m), int(a) if a else None) for j1, _j2, m, a in RE_PAIRE.findall(t)]
    if not brutes:
        return None
    sans = [(j, m) for j, m, a in brutes if a is None]
    dates = [d for j, m, a in brutes if a and (d := _faire(a, m, j))]
    if sans:
        # la fin de la période est la prochaine occurrence à venir ; le début est la dernière occurrence avant la fin
        if dates:
            fin = max(dates)
        else:
            j, m = (RE_DATE.findall(t)[-1][0], _mois(RE_DATE.findall(t)[-1][1]))
            fin = next((d for a in range(auj.year, auj.year + 5) if (d := _faire(a, m, int(j))) and d >= auj), auj)
        dates.append(fin)
        for j, m in sans:
            d = _faire(fin.year, m, j)
            if d and d > fin:
                d = _faire(fin.year - 1, m, j)
            if d:
                dates.append(d)
    if not dates:
        return None
    a, b = min(dates), max(dates)
    return a.isoformat(), b.isoformat() if b > a else None


def lire_heure(texte: str) -> str | None:
    m = RE_HEURE.search(texte)
    return f"{int(m[1]):02d}:{m[2] or '00'}" if m else None


def lire_prix(texte: str) -> dict | None:
    t = sans_accents(texte)
    vals = [float(x.replace(",", ".")) for x in re.findall(r"(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:€|euros?\b)", t)]
    if vals:
        return {"min": min(vals), "max": max(vals), "gratuit": max(vals) == 0}
    if re.search(r"\bgratuit|entree libre|acces libre", t):
        return {"min": 0, "max": 0, "gratuit": True}
    return None


def lire_statut(texte: str) -> str:
    t = sans_accents(texte)
    for rx, st in ((r"\bannulee?s?\b", "annule"), (r"\breporte(?:e|s|es)?\b", "reporte"), (r"\bcomplet\b|\bsold out\b", "complet")):
        if re.search(rx, t):
            return st
    return "inconnu"
