"use client";

import dynamic from "next/dynamic";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { correspond, OPTIONNELLES } from "@/lib/filtre";
import { etatSource, SOURCES } from "@/lib/sources";
import { distanceKm, jourParis, joursEntre, sansAccents } from "@/lib/texte";
import Entete from "./Entete";
import Evenement from "./Evenement";
import { cap, COULEUR, LABEL, MOIS_LONG, RUBRIQUES, SOUS } from "./format";
import { Ico } from "./Icones";
import { Panneau, Position, TOUT, Types } from "./Panneaux";
import Parametres, { REGLAGES } from "./Parametres";
import { usePush } from "./usePush";

const Carte = dynamic(() => import("./Carte"), { ssr: false, loading: () => <p className="vide">Chargement de la carte…</p> });

const RAYONS = [10, 20, 30, 50, 80, "all"];
const PAGE = 60;

// État mémorisé sur le téléphone
function useMemoire(cle, defaut) {
  const [v, setV] = useState(defaut);
  const pret = useRef(false);
  useEffect(() => {
    try {
      const x = localStorage.getItem(`sorties.${cle}`);
      if (x) setV(JSON.parse(x));
    } catch {}
    pret.current = true;
  }, [cle]);
  const set = useCallback(
    (n) =>
      setV((a) => {
        const x = typeof n === "function" ? n(a) : n;
        try {
          localStorage.setItem(`sorties.${cle}`, JSON.stringify(x));
        } catch {}
        return x;
      }),
    [cle],
  );
  return [v, set];
}

// Week-end : du vendredi soir au dimanche. Le dimanche, celui en cours.
function weekend(auj) {
  const j = new Date(`${auj}T12:00:00Z`).getUTCDay();
  const plus = (n) => new Date(Date.parse(`${auj}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  if (j === 0) return [auj, auj];
  if (j === 6) return [auj, plus(1)];
  return [plus(5 - j), plus(7 - j)];
}
const chevauche = (e, a, b) => e.date_debut <= b && (e.date_fin || e.date_debut) >= a;
// une expo de trois mois n'est pas « ce soir » : on garde les dates uniques et les périodes courtes
const courte = (e) => !e.date_fin || (!e.plusieurs && joursEntre(e.date_debut, e.date_fin) <= 10);

export default function Page() {
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState(false);
  const [onglet, setOnglet] = useState("liste");
  const [panneau, setPanneau] = useState(null);
  const [q, setQ] = useState("");
  const [chips, setChips] = useState([]);
  const [mois, setMois] = useState("");
  const [lieu, setLieu] = useState(null);
  const [limite, setLimite] = useState(PAGE);
  const [favs, setFavs] = useMemoire("favoris", []);
  const [pos, setPos] = useMemoire("position", null);
  const [rayon, setRayon] = useMemoire("rayon", 30);
  const [recents, setRecents] = useMemoire("adresses", []);
  const [filtre, setFiltre] = useMemoire("types", TOUT);
  const [tri, setTri] = useMemoire("tri", "date");
  const [reglagesLus, setReglages] = useMemoire("reglages", REGLAGES);
  const reglages = useMemo(() => ({ ...REGLAGES, ...reglagesLus }), [reglagesLus]);
  const recherche = useDeferredValue(q);
  const auj = jourParis();

  useEffect(() => {
    const p = new URLSearchParams(location.search);
    if (p.has("favoris")) setOnglet("favoris");
    else if (!p.has("nouveaux")) {
      try {
        if (JSON.parse(localStorage.getItem("sorties.reglages"))?.ouverture === "carte") setOnglet("carte");
      } catch {}
    }
    if (p.has("nouveaux")) setChips(["nouveaux"]);
    if (p.has("srfc")) {
      setChips(["srfc"]);
      setOnglet("liste");
    }
    let t;
    const charger = async () => {
      try {
        const r = await fetch("/api/events");
        if (!r.ok) throw new Error();
        const d = await r.json();
        setData(d);
        setErreur(!navigator.onLine); // hors ligne, le service worker rend la dernière liste
        if (!d.events.length) t = setTimeout(charger, 8000); // toute première collecte en cours
      } catch {
        setErreur(true);
      }
    };
    charger();
    const retour = () => document.visibilityState === "visible" && charger();
    document.addEventListener("visibilitychange", retour);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", retour);
    };
  }, []);

  const zone = pos && rayon !== "all" ? { lat: pos.lat, lon: pos.lon, rayon } : null;
  const push = usePush({ zone, filtre, favs, deps: reglages.deps, srfc: reglages.srfc });

  // Préparation : texte de recherche et distance, une seule fois par chargement ou changement de position
  const tous = useMemo(() => {
    const seuil = Date.now() - 7 * 86400000;
    return (data?.events || [])
      .filter((e) => (e.date_fin || e.date_debut) >= auj)
      .map((e) => ({
        ...e,
        dist: pos && e.lat != null ? distanceKm(pos, e) : null,
        cherche: sansAccents([e.titre, e.lieu, e.ville, e.festival].join(" ")),
        nouveau: !e.initial && !e.rubriques.some((x) => x === "srfc" || x === "seance") && Date.parse(e.firstSeen) > seuil,
      }));
  }, [data, pos, auj]);

  const favSet = useMemo(() => new Set(favs), [favs]);
  const estFav = useCallback((e) => e.ids.some((i) => favSet.has(i)), [favSet]);
  const basculerFav = useCallback((e) => setFavs((f) => (e.ids.some((i) => f.includes(i)) ? f.filter((i) => !e.ids.includes(i)) : [...f, e.ids[0]])), [setFavs]);
  const ouvrirLieu = useCallback((e) => {
    setLieu({ lieu: e.lieu, ville: e.ville });
    setOnglet("liste");
    scrollTo(0, 0);
  }, []);

  // Filtres communs à la liste et à la carte (tout sauf le rayon)
  const seules = useMemo(() => Object.entries({ cine: "seance", srfc: "srfc" }).filter(([c]) => chips.includes(c)).map(([, r]) => r), [chips]);
  const filtres = useMemo(() => {
    const mots = sansAccents(recherche).split(" ").filter(Boolean);
    const [a, b] = weekend(auj);
    // « Séances ciné » et « Stade Rennais » n'affichent que leur rubrique, sans le délai « planifier » : les cinémas publient une à deux semaines à l'avance
    const debut = seules.length ? auj : jourParis(reglages.delai);
    return tous.filter((e) => {
      if (lieu) return e.lieu === lieu.lieu && e.ville === lieu.ville;
      if (seules.length ? !e.rubriques.some((x) => seules.includes(x)) : !correspond(e, filtre)) return false;
      if (e.dep && !reglages.deps.includes(e.dep)) return false;
      if (reglages.masquer && (e.statut === "complet" || e.statut === "annule")) return false;
      if (debut > auj && (e.date_fin || e.date_debut) < debut) return false;
      if (mots.length && !mots.every((m) => e.cherche.includes(m))) return false;
      if (mois && !(e.date_debut.slice(0, 7) <= mois && (e.date_fin || e.date_debut).slice(0, 7) >= mois)) return false;
      for (const c of chips) {
        if (c === "gratuit" && !e.gratuit) return false;
        if (c === "soir" && !(courte(e) && chevauche(e, auj, auj))) return false;
        if (c === "weekend" && !(courte(e) && chevauche(e, a, b))) return false;
        if (c === "jeune" && !e.rubriques.includes("jeune-public")) return false;
        if (c === "nouveaux" && !e.nouveau) return false;
      }
      return true;
    });
  }, [tous, filtre, recherche, mois, chips, seules, lieu, auj, reglages]);

  const liste = useMemo(() => {
    if (onglet === "favoris") return tous.filter(estFav);
    return filtres.filter((e) => lieu || !zone || (e.dist != null && e.dist <= zone.rayon));
  }, [onglet, tous, filtres, estFav, lieu, zone?.lat, zone?.lon, zone?.rayon]);

  const compte = useMemo(() => {
    const n = {};
    for (const e of tous) {
      if (zone && !(e.dist != null && e.dist <= zone.rayon)) continue;
      e.rubriques.forEach((r) => (n[r] = (n[r] || 0) + 1));
      e.sous.forEach((s) => (n[`s:${s}`] = (n[`s:${s}`] || 0) + 1));
    }
    return n;
  }, [tous, zone?.lat, zone?.lon, zone?.rayon]);

  const { sections, enCours, annee, total } = useMemo(() => {
    const annee = liste.filter((e) => e.permanent);
    const enCours = liste.filter((e) => !e.permanent && e.date_debut < auj);
    const avenir = liste.filter((e) => !e.permanent && e.date_debut >= auj);
    const sections = [];
    if (tri === "distance" && pos && onglet !== "favoris") {
      avenir.sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9) || a.date_debut.localeCompare(b.date_debut));
      if (avenir.length) sections.push(["Du plus proche au plus loin", avenir]);
    } else {
      for (const e of avenir) {
        const m = e.date_debut.slice(0, 7);
        const nom = `${cap(MOIS_LONG[+m.slice(5) - 1])} ${m.slice(0, 4)}`;
        if (sections.at(-1)?.[0] !== nom) sections.push([nom, []]);
        sections.at(-1)[1].push(e);
      }
    }
    enCours.sort((a, b) => a.date_fin.localeCompare(b.date_fin)); // ce qui se termine bientôt d'abord
    return { sections, enCours, annee, total: avenir.length };
  }, [liste, tri, pos, onglet, auj]);

  useEffect(() => setLimite(PAGE), [onglet, filtre, recherche, mois, chips, lieu, tri, rayon, pos, reglages]);

  // Affichage progressif : la suite arrive quand on approche du bas
  const sentinelle = useRef(null);
  useEffect(() => {
    const el = sentinelle.current;
    if (!el) return;
    const o = new IntersectionObserver((x) => x[0].isIntersecting && setLimite((n) => n + PAGE), { rootMargin: "900px" });
    o.observe(el);
    return () => o.disconnect();
  }, [limite, total, onglet]);

  const moisDispo = useMemo(() => [...new Set(tous.filter((e) => e.date_debut >= auj).map((e) => e.date_debut.slice(0, 7)))].sort().slice(0, 14), [tous, auj]);
  const chip = (c) => setChips((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l.filter((x) => !(["soir", "weekend"].includes(c) && ["soir", "weekend"].includes(x))), c]));
  const choisirPos = (p, garder) => {
    setPos(p);
    if (garder) setRecents((r) => [p, ...r.filter((x) => x.label !== p.label)].slice(0, 5));
    setPanneau(null);
  };
  const defautTypes = filtre.r.length === TOUT.r.length && !filtre.r.some((x) => OPTIONNELLES.includes(x)) && filtre.s.length === TOUT.s.length;
  const nTypes = filtre.r.length;
  const aller = (o) => {
    setOnglet(o);
    setLieu(null);
    scrollTo(0, 0);
  };
  const carte = (e) => <Evenement key={e.ids[0]} e={e} duree={reglages.duree} favori={estFav(e)} nouveau={e.nouveau} onFavori={basculerFav} onLieu={ouvrirLieu} />;

  const panne = data ? SOURCES.some((x) => etatSource(x, data.sources?.[x.nom]).niveau === "panne") : false;
  let reste = limite;
  const vide = !total && !enCours.length && !annee.length;

  return (
    <>
      <Entete
        actions={
          <div className="actions">
            <button className="pos" onClick={() => setPanneau("position")}>
              {Ico.lieu}
              <span>{pos ? pos.label : "Ma zone"}</span>
            </button>
            <button className={`rouage ${onglet === "parametres" ? "on" : ""} ${panne ? "panne" : ""}`} onClick={() => aller("parametres")} aria-label={panne ? "Paramètres, un site source ne répond plus" : "Paramètres"}>
              {Ico.reglages}
            </button>
          </div>
        }
      >
        {(onglet === "liste" || onglet === "carte") && !lieu ? (
          <div className="outils">
            <label className="recherche">
              {Ico.loupe}
              <input type="search" placeholder="Artiste, salle, ville…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
            </label>
            <div className="chips">
              <button className={defautTypes ? "types" : "types on"} onClick={() => setPanneau("types")}>
                {Ico.filtres} Types{defautTypes ? "" : ` · ${nTypes}`}
              </button>
              <select className={mois ? "on" : ""} value={mois} onChange={(e) => setMois(e.target.value)} aria-label="Mois">
                <option value="">Tous les mois</option>
                {moisDispo.map((m) => (
                  <option key={m} value={m}>
                    {cap(MOIS_LONG[+m.slice(5) - 1])} {m.slice(0, 4)}
                  </option>
                ))}
              </select>
              {[
                ["cine", "Séances ciné"],
                ["weekend", "Ce week-end"],
                ["srfc", "Stade Rennais"],
                ["gratuit", "Gratuit"],
                ["jeune", "Jeune public"],
                ["nouveaux", "Nouveaux"],
                ["soir", "Ce soir"],
              ].map(([c, l]) => (
                <button key={c} className={chips.includes(c) ? "on" : ""} aria-pressed={chips.includes(c)} onClick={() => chip(c)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </Entete>

      {onglet === "carte" ? (
        <main className="vue-carte">
          <Carte events={filtres} pos={pos} />
          <details className="legende">
            <summary>
              {filtres.length} sorties · légende
            </summary>
            <ul>
              {RUBRIQUES.filter((r) => (seules.length ? seules.includes(r.code) : !OPTIONNELLES.includes(r.code) || filtre.r.includes(r.code))).map((r) => (
                <li key={r.code}>
                  <i style={{ background: r.couleur }} />
                  {r.label}
                </li>
              ))}
            </ul>
            <p>Un point par lieu, ou par commune quand la salle n&apos;est pas localisée. Le rayon ne s&apos;applique qu&apos;à la liste.</p>
          </details>
        </main>
      ) : onglet === "parametres" ? (
        <Parametres
          reglages={reglages}
          setReglages={setReglages}
          sources={data?.sources}
          updatedAt={data?.updatedAt}
          pos={pos}
          rayon={rayon}
          setRayon={setRayon}
          tri={tri}
          setTri={setTri}
          nTypes={defautTypes ? "Tous" : nTypes}
          alertes={push.actif}
          ouvrir={setPanneau}
          effacer={async () => {
            if (push.actif) await push.desactiver();
            Object.keys(localStorage).forEach((k) => k.startsWith("sorties.") && localStorage.removeItem(k));
            location.href = "/";
          }}
        />
      ) : (
        <main className="liste">
          {lieu ? (
            <div className="titre-lieu">
              <button onClick={() => setLieu(null)}>← Retour</button>
              <h2>{lieu.lieu}</h2>
              <p>{lieu.ville}, toute la programmation à venir</p>
            </div>
          ) : onglet === "favoris" ? (
            <h2 className="titre">Mes favoris</h2>
          ) : (
            <div className="barre-liste">
              <b>
                {total} à venir
              </b>
              {pos ? (
                <>
                  <select value={rayon} onChange={(e) => setRayon(e.target.value === "all" ? "all" : +e.target.value)} aria-label="Rayon">
                    {RAYONS.map((r) => (
                      <option key={r} value={r}>
                        {r === "all" ? "Sans limite" : `À ${r} km`}
                      </option>
                    ))}
                  </select>
                  <select value={tri} onChange={(e) => setTri(e.target.value)} aria-label="Trier">
                    <option value="date">Par date</option>
                    <option value="distance">Par distance</option>
                  </select>
                </>
              ) : (
                <button onClick={() => setPanneau("position")}>Près de chez moi</button>
              )}
            </div>
          )}

          {erreur ? (
            <p className="bandeau" role="status">
              {data ? "Hors connexion : voici la dernière liste chargée." : "Impossible de charger les sorties. Vérifiez votre connexion."}
            </p>
          ) : null}
          {!data && !erreur ? <div className="squelette" aria-label="Chargement">{[0, 1, 2, 3, 4].map((i) => <div key={i} />)}</div> : null}
          {data && !data.events.length ? <p className="vide">Première collecte en cours. Les sorties s&apos;affichent dans une minute ou deux.</p> : null}

          {enCours.length ? (
            <details className="section" open={onglet === "favoris" || !!lieu || !total}>
              <summary>
                En cours <span>{enCours.length}</span>
              </summary>
              {enCours.slice(0, 200).map(carte)}
            </details>
          ) : null}

          {sections.map(([nom, evs]) => {
            if (reste <= 0) return null;
            const vus = evs.slice(0, reste);
            reste -= evs.length;
            return (
              <section key={nom}>
                <h2 className="mois">
                  {nom} <span>{evs.length}</span>
                </h2>
                {vus.map(carte)}
              </section>
            );
          })}
          {limite < total ? <div ref={sentinelle} className="suite">Chargement de la suite…</div> : null}

          {annee.length && limite >= total ? (
            <details className="section">
              <summary>
                Toute l&apos;année <span>{annee.length}</span>
              </summary>
              {annee.slice(0, 200).map(carte)}
            </details>
          ) : null}

          {data?.events.length && vide ? (
            <div className="vide">
              {onglet === "favoris" ? (
                <p>Touchez l&apos;étoile d&apos;une sortie pour la retrouver ici et recevoir un rappel la veille.</p>
              ) : (
                <>
                  <p>Aucune sortie avec ces filtres.</p>
                  <button
                    onClick={() => {
                      setChips([]);
                      setMois("");
                      setQ("");
                      setFiltre(TOUT);
                      if (pos) setRayon("all");
                      setReglages(REGLAGES);
                    }}
                  >
                    Enlever tous les filtres
                  </button>
                </>
              )}
            </div>
          ) : null}

          <footer>
            <button onClick={() => aller("parametres")}>État des sources et paramètres</button>
            <a href="/mentions-legales">Mentions légales</a>
          </footer>
        </main>
      )}

      {panneau === "types" ? (
        <Panneau titre="Types de sorties" onFermer={() => setPanneau(null)}>
          <Types filtre={filtre} setFiltre={setFiltre} compte={compte} />
        </Panneau>
      ) : null}
      {panneau === "position" ? (
        <Panneau titre="Votre position" onFermer={() => setPanneau(null)}>
          <Position pos={pos} setPos={setPos} recents={recents} onChoix={choisirPos} />
        </Panneau>
      ) : null}
      {panneau === "alertes" ? (
        <Panneau titre="Alertes" onFermer={() => setPanneau(null)}>
          <p>Soyez prévenu dès qu&apos;une sortie qui vous plaît est annoncée, la veille de vos favoris, et si un favori est complet ou annulé.</p>
          <dl className="resume">
            <dt>Zone</dt>
            <dd>{zone ? `${pos.label}, ${rayon} km autour` : "Toute la Bretagne"}</dd>
            <dt>Types</dt>
            <dd className="puces">
              {defautTypes
                ? "Tous les types culturels"
                : filtre.r.length
                  ? RUBRIQUES.filter((r) => filtre.r.includes(r.code)).map((r) => (
                      <span key={r.code} style={{ "--c": COULEUR[r.code] }}>
                        {r.label}
                        {r.code === "musique" && filtre.s.length < SOUS.length ? ` (${filtre.s.map((s) => LABEL[s]).join(" ; ")})` : ""}
                      </span>
                    ))
                  : "Aucun type coché : vous ne recevrez que les rappels de vos favoris"}
            </dd>
            <dt>Favoris</dt>
            <dd>{favs.length}</dd>
          </dl>
          <label className="reglage">
            <span>
              Billetterie du Stade Rennais
              <small>Date d&apos;ouverture annoncée, veille et jour de l&apos;ouverture, places PMR comprises quand leur date est publiée</small>
            </span>
            <input type="checkbox" checked={!!reglages.srfc} onChange={(e) => setReglages((r) => ({ ...r, srfc: e.target.checked }))} />
          </label>
          {push.possible === false ? (
            <p className="note">Les notifications ne sont pas disponibles ici. Sur iPhone, ajoutez d&apos;abord l&apos;appli à l&apos;écran d&apos;accueil (Partager, puis « Sur l&apos;écran d&apos;accueil »), et ouvrez-la depuis son icône.</p>
          ) : push.actif ? (
            <div className="boutons">
              <button disabled={push.occupe} onClick={push.tester}>
                Tester
              </button>
              <button disabled={push.occupe} onClick={push.desactiver}>
                Désactiver
              </button>
            </div>
          ) : (
            <button className="principal" disabled={push.occupe || push.possible === null} onClick={push.activer}>
              {Ico.cloche} Activer les alertes
            </button>
          )}
          {push.msg ? (
            <p className="note" role="status">
              {push.msg}
            </p>
          ) : null}
          <div className="boutons">
            <button onClick={() => setPanneau("types")}>Changer les types</button>
            <button onClick={() => setPanneau("position")}>Changer la zone</button>
          </div>
          <p className="note">
            <a href="/mentions-legales">Données personnelles et mentions légales</a>
          </p>
        </Panneau>
      ) : null}

      <nav className="bas" aria-label="Navigation">
        <button className={onglet === "liste" ? "on" : ""} onClick={() => aller("liste")}>
          {Ico.liste}
          <span>Sorties</span>
        </button>
        <button className={onglet === "carte" ? "on" : ""} onClick={() => aller("carte")}>
          {Ico.carte}
          <span>Carte</span>
        </button>
        <button className={onglet === "favoris" ? "on" : ""} onClick={() => aller("favoris")}>
          {Ico.etoile}
          <span>Favoris{favs.length ? ` · ${favs.length}` : ""}</span>
        </button>
        <button className={panneau === "alertes" ? "on" : ""} onClick={() => setPanneau("alertes")}>
          <i className={push.actif ? "actif" : ""}>{Ico.cloche}</i>
          <span>Alertes</span>
        </button>
      </nav>
    </>
  );
}
