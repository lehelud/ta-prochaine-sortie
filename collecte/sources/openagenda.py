"""OpenAgenda (API v2) : actif seulement si la clé gratuite OPENAGENDA_KEY est fournie."""

from __future__ import annotations

import os
import time
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from commun import USER_AGENT, Event, lire_prix, log, propre

NOM = "OpenAgenda"
API = "https://api.openagenda.com/v2"
RECHERCHES = ["Rennes", "Brest", "Quimper", "Lorient", "Vannes", "Saint-Brieuc", "Saint-Malo", "Nantes", "Bretagne", "Finistère", "Morbihan", "Côtes d'Armor", "Ille-et-Vilaine"]
DEPS = {"Ille-et-Vilaine": "35", "Finistère": "29", "Morbihan": "56", "Côtes-d'Armor": "22", "Loire-Atlantique": "44"}
PARIS = ZoneInfo("Europe/Paris")
MAX_AGENDAS = 80
MAX_CRENEAUX = 12


def _fr(x: object) -> str:
    if isinstance(x, dict):
        x = x.get("fr") or next(iter(x.values()), "")
    return propre(", ".join(map(str, x)) if isinstance(x, list) else str(x or ""))


def convertir(e: dict, agenda: str) -> list[Event]:
    lieu = e.get("location") or {}
    dep = DEPS.get(lieu.get("department") or "")
    if not dep or not _fr(e.get("title")):
        return []
    maintenant = datetime.now(PARIS)
    creneaux = []
    for t in e.get("timings") or [e.get("nextTiming") or e.get("firstTiming") or {}]:
        if t.get("begin") and t.get("end"):
            a, b = (datetime.fromisoformat(t[k].replace("Z", "+00:00")).astimezone(PARIS) for k in ("begin", "end"))
            if b >= maintenant:
                creneaux.append(a)
    if not creneaux:
        return []
    creneaux.sort()
    url = f"https://openagenda.com/agendas/{agenda}/events/{e.get('uid')}"
    base: dict[str, Any] = {
        "url": url,
        "titre": _fr(e.get("title")),
        "lieu": propre(lieu.get("name")) or None,
        "ville": propre(lieu.get("city")) or None,
        "departement": dep,
        "lat": lieu.get("latitude"),
        "lon": lieu.get("longitude"),
        "precis": lieu.get("latitude") is not None,
        "description": f"{_fr(e.get('description'))} {_fr(e.get('keywords'))}"[:300],
        "prix": lire_prix(_fr(e.get("conditions"))),
        "statut": {4: "reporte", 5: "complet", 6: "annule"}.get(e.get("status") or 0, "inconnu"),
    }
    if len(creneaux) > MAX_CRENEAUX:
        return [Event(key=f"{NOM}|{e['uid']}", date_debut=creneaux[0].date().isoformat(), date_fin=creneaux[-1].date().isoformat(), **base)]
    return [Event(key=f"{NOM}|{e['uid']}|{c:%Y-%m-%dT%H:%M}", date_debut=c.date().isoformat(), heure=f"{c:%H:%M}" if c.hour else None, **base) for c in creneaux]


def collecter(etat: dict) -> tuple[list[Event], dict]:
    cle = os.getenv("OPENAGENDA_KEY")
    if not cle:
        log.info("%s : pas de clé OPENAGENDA_KEY, source ignorée", NOM)
        return [], {"ignoree": True}
    evs: dict[str, Event] = {}
    with httpx.Client(headers={"User-Agent": USER_AGENT, "key": cle}, timeout=30) as http:
        agendas: dict[int, None] = {}
        for mot in RECHERCHES:
            r = http.get(f"{API}/agendas", params={"search": mot, "size": 20, "official": 1})
            r.raise_for_status()
            agendas.update({a["uid"]: None for a in r.json().get("agendas", [])})
            time.sleep(0.5)
        for uid in list(agendas)[:MAX_AGENDAS]:
            apres: list = []
            for _ in range(5):
                q: Any = [("relative[]", "current"), ("relative[]", "upcoming"), ("size", "100"), ("detailed", "1"), *(("after[]", str(x)) for x in apres)]
                r = http.get(f"{API}/agendas/{uid}/events", params=q)
                if r.status_code != 200:
                    break
                d = r.json()
                for e in d.get("events", []):
                    evs.update({x.key: x for x in convertir(e, str(uid))})
                apres = d.get("after") or []
                time.sleep(0.5)
                if not apres or not d.get("events"):
                    break
    return list(evs.values()), {}
