"""Relève les sorties culturelles et les envoie à l'appli.

    uv run python veille_sorties.py                     # collecte et envoi (si INGEST_URL est défini)
    uv run python veille_sorties.py --essai             # n'envoie rien, montre des exemples par source
    uv run python veille_sorties.py --essai -s Spectable
"""

from __future__ import annotations

import argparse
import gzip
import json
import logging
import os
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from pathlib import Path
from typing import Any

import httpx

import genres
from commun import USER_AGENT, Event, Interdit, aujourdhui, log
from sources import (
    cinemas_independants,
    festfr,
    infoconcert,
    openagenda,
    spectable,
    stade_rennais,
    tourisme_bretagne,
    tourisme_rennes,
)
from sources.salles_rennes import SALLES

MODULES: list[Any] = [infoconcert, *SALLES, tourisme_rennes, tourisme_bretagne, spectable, festfr, openagenda, stade_rennais, cinemas_independants]
SOURCES = {m.NOM: m for m in MODULES}
# Ces deux sites répondent « 403 » au robot : on respecte ce refus. À réactiver si un accès est accordé.
REFUSENT = {"Infoconcert", "Spectable"}
AUDIENCE = "ta-prochaine-sortie"


def relever(nom: str, etat: dict) -> tuple[str, list[Event], dict, str | None]:
    debut = time.monotonic()
    try:
        evs, infos = SOURCES[nom].collecter(etat)
    except Interdit as exc:
        return nom, [], {}, f"robots.txt : {exc}"
    except Exception as exc:  # une source en panne ne bloque pas les autres
        log.exception("%s en échec", nom)
        return nom, [], {}, str(exc).splitlines()[0][:200] if str(exc) else type(exc).__name__
    auj = aujourdhui().isoformat()
    evs = [e for e in evs if (e.date_fin or e.date_debut) >= auj]
    log.info("%s : %d événements en %d s", nom, len(evs), time.monotonic() - debut)
    if not evs and not infos.get("ignoree"):
        return nom, [], infos, "0 événement lu (structure du site modifiée ?)"
    return nom, evs, infos, infos.get("erreur")


def jeton() -> str:
    if s := os.getenv("INGEST_SECRET"):
        return s
    url, tok = os.getenv("ACTIONS_ID_TOKEN_REQUEST_URL"), os.getenv("ACTIONS_ID_TOKEN_REQUEST_TOKEN")
    if not (url and tok):
        raise RuntimeError("ni jeton OIDC GitHub ni INGEST_SECRET disponible")
    r = httpx.get(f"{url}&audience={AUDIENCE}", headers={"Authorization": f"Bearer {tok}"}, timeout=20)
    r.raise_for_status()
    return r.json()["value"]


def envoyer(url: str, releves: list[dict], trouves: dict[str, str], bilan: list[dict], annonces: list[dict]) -> None:
    corps = gzip.compress(json.dumps({"releves": releves, "genres": trouves, "etats": bilan, "annonces": annonces}, ensure_ascii=False).encode())
    r = httpx.post(url, content=corps, headers={"Authorization": f"Bearer {jeton()}", "Content-Type": "application/octet-stream", "User-Agent": USER_AGENT}, timeout=300)
    if r.status_code != 200:
        raise RuntimeError(f"HTTP {r.status_code} : {r.text[:300]}")
    log.info("Appli : %s", r.text)


def montrer(nom: str, evs: list[Event]) -> None:
    n = len(evs) or 1
    taux = {c: f"{sum(bool(getattr(e, c)) for e in evs) * 100 // n} %" for c in ("heure", "ville", "lieu", "prix", "categorie_source")}
    print(f"\n=== {nom} : {len(evs)} événements | renseigné : {taux}")
    print("catégories :", Counter(e.categorie_source for e in evs).most_common(12))
    print("statuts :", dict(Counter(e.statut for e in evs)))
    for e in evs[:: max(1, n // 8)][:8]:
        print(" -", json.dumps({k: v for k, v in asdict(e).items() if v and k != "key"}, ensure_ascii=False)[:420])


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--etat", type=Path, default=Path("etat.json"))
    p.add_argument("-s", "--source", action="append", choices=list(SOURCES))
    p.add_argument("--essai", action="store_true", help="n'envoie rien et n'enregistre pas l'état")
    a = p.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)

    etats = json.loads(a.etat.read_text(encoding="utf-8")) if a.etat.exists() else {}
    noms = a.source or [n for n in SOURCES if n not in REFUSENT]
    # un fil par site : chacun garde son propre rythme, le total dure autant que le plus lent
    # les genres se cherchent en même temps, sur les concerts déjà dans l'appli
    url = None if a.essai else os.getenv("INGEST_URL")
    with ThreadPoolExecutor(len(noms) + 1) as ex:
        futur = ex.submit(genres.chercher, url.replace("/api/ingest", "/api/events"), etats.setdefault("genres", {})) if url else None
        resultats = list(ex.map(lambda n: relever(n, etats.setdefault(n, {})), noms))

    erreurs = [f"{nom} : {err}" for nom, _, _, err in resultats if err]
    for nom, evs, _, _ in resultats:
        montrer(nom, evs)
    releves = [{"source": nom, "evenements": [asdict(e) for e in evs], "amorcage": bool(infos.get("amorcage"))} for nom, evs, infos, _ in resultats if evs]
    if not a.essai:
        a.etat.write_text(json.dumps(etats, ensure_ascii=False), encoding="utf-8")  # gardé même si la suite échoue
        trouves: dict[str, str] = {}
        try:
            trouves = futur.result() if futur else {}
        except Exception as exc:  # facultatif : n'empêche pas l'envoi
            log.warning("Genres : %s", exc)
        # l'état de chaque site part même si rien n'a été lu : la page Paramètres le montre
        bilan = [{"source": nom, "erreur": err} for nom, _, infos, err in resultats if not infos.get("ignoree")]
        annonces = [a for _, _, infos, _ in resultats for a in infos.get("annonces", [])]
        if url:
            try:
                envoyer(url, releves, trouves, bilan, annonces)
            except Exception as exc:
                erreurs.append(f"envoi : {exc}")
    for e in erreurs:
        log.error(e)
    # code non nul : GitHub envoie un mail, signe qu'un site a changé
    return 1 if erreurs else 0


if __name__ == "__main__":
    sys.exit(main())
