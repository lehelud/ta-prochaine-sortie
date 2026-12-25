"use client";

import { useState } from "react";
import { etatSource, SOURCES } from "@/lib/sources";

export const DEPS = [
  ["35", "Ille-et-Vilaine"],
  ["22", "Côtes-d'Armor"],
  ["29", "Finistère"],
  ["56", "Morbihan"],
  ["44", "Loire-Atlantique"],
];
export const REGLAGES = { deps: DEPS.map((d) => d[0]), delai: 0, masquer: false, duree: 2, ouverture: "liste", srfc: false };

const quand = (iso) => {
  if (!iso) return "jamais";
  const h = (Date.now() - Date.parse(iso)) / 3600000;
  const date = new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const age = h < 1 ? "il y a moins d'une heure" : h < 48 ? `il y a ${Math.round(h)} h` : `il y a ${Math.round(h / 24)} jours`;
  return `${date} (${age})`;
};

function Choix({ titre, aide, valeur, options, onChange }) {
  return (
    <label className="reglage">
      <span>
        {titre}
        {aide ? <small>{aide}</small> : null}
      </span>
      <select value={valeur} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function Parametres({ reglages, setReglages, sources, updatedAt, pos, rayon, setRayon, tri, setTri, nTypes, alertes, ouvrir, effacer }) {
  const [confirme, setConfirme] = useState(false);
  const maj = (x) => setReglages((r) => ({ ...r, ...x }));
  const basculerDep = (d) => maj({ deps: reglages.deps.includes(d) ? reglages.deps.filter((x) => x !== d) : [...reglages.deps, d] });
  // de la source qui apporte le plus de sorties à celle qui en apporte le moins
  const etats = SOURCES.map((s) => ({ ...s, suivi: sources?.[s.nom], ...etatSource(s, sources?.[s.nom]) })).sort((a, b) => (b.suivi?.total || 0) - (a.suivi?.total || 0));
  const actives = etats.filter((e) => e.niveau !== "inactif");
  const enPanne = actives.filter((e) => e.niveau !== "ok").length;

  return (
    <main className="liste parametres">
      <h2 className="titre">Paramètres</h2>

      <section>
        <h3>Zone et types</h3>
        <button className="reglage" onClick={() => ouvrir("position")}>
          <span>Position</span>
          <b>{pos ? pos.label : "Non définie"}</b>
        </button>
        <Choix titre="Rayon de la liste" aide={pos ? null : "S'applique quand une position est définie"} valeur={rayon} options={[...[10, 20, 30, 50, 80].map((r) => [r, `${r} km`]), ["all", "Sans limite"]]} onChange={(v) => setRayon(v === "all" ? "all" : +v)} />
        <button className="reglage" onClick={() => ouvrir("types")}>
          <span>Types de sorties suivis</span>
          <b>{nTypes}</b>
        </button>
        <fieldset>
          <legend>Départements affichés</legend>
          {DEPS.map(([d, nom]) => (
            <label key={d} className="case">
              <input type="checkbox" checked={reglages.deps.includes(d)} onChange={() => basculerDep(d)} />
              <span>
                {nom} ({d})
              </span>
            </label>
          ))}
        </fieldset>
      </section>

      <section>
        <h3>Affichage</h3>
        <Choix
          titre="Montrer les sorties"
          aide="Pour planifier sans voir les dates trop proches"
          valeur={reglages.delai}
          options={[
            [0, "Dès aujourd'hui"],
            [7, "Dans 1 semaine et plus"],
            [14, "Dans 2 semaines et plus"],
            [30, "Dans 1 mois et plus"],
          ]}
          onChange={(v) => maj({ delai: +v })}
        />
        <Choix titre="Trier la liste" valeur={tri} options={[["date", "Par date"], ["distance", "Par distance"]]} onChange={setTri} />
        <Choix titre="Ouvrir l'appli sur" valeur={reglages.ouverture} options={[["liste", "La liste"], ["carte", "La carte"]]} onChange={(v) => maj({ ouverture: v })} />
        <label className="reglage">
          <span>Masquer les sorties complètes ou annulées</span>
          <input type="checkbox" checked={reglages.masquer} onChange={(e) => maj({ masquer: e.target.checked })} />
        </label>
      </section>

      <section>
        <h3>Agenda et alertes</h3>
        <Choix titre="Durée d'une sortie dans l'agenda" aide="Les sites donnent rarement l'heure de fin" valeur={reglages.duree} options={[[1, "1 h"], [2, "2 h"], [3, "3 h"], [4, "4 h"]]} onChange={(v) => maj({ duree: +v })} />
        <button className="reglage" onClick={() => ouvrir("alertes")}>
          <span>Notifications</span>
          <b>{alertes ? "Activées" : "Désactivées"}</b>
        </button>
      </section>

      <section>
        <h3>Sites sources</h3>
        <p className="note" role="status">
          {!sources ? "État indisponible pour le moment." : enPanne ? `${enPanne} site${enPanne > 1 ? "s" : ""} sur ${actives.length} à surveiller.` : `Les ${actives.length} sites connectés répondent normalement.`}
          {updatedAt ? ` Liste mise à jour le ${quand(updatedAt)}.` : ""}
        </p>
        <ul className="sources">
          {etats.map((s) => (
            <li key={s.nom} className={s.niveau}>
              <div>
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.nom}
                </a>
                <b>{s.libelle}</b>
              </div>
              <p>{s.role}</p>
              {s.niveau !== "inactif" ? (
                <p>
                  Dernier relevé réussi : {quand(s.suivi.maj)}
                  <br />
                  {s.suivi.total ?? 0} événements suivis
                </p>
              ) : null}
              {s.detail ? <p className="detail">{s.detail}</p> : null}
            </li>
          ))}
        </ul>
        <p className="note">Les sites sont relus toutes les 6 heures environ, DATAtourisme une fois par jour.</p>
      </section>

      <section>
        <h3>Données</h3>
        {confirme ? (
          <>
            <p>Vos favoris, votre position et vos réglages seront effacés de cet appareil.</p>
            <div className="boutons">
              <button onClick={() => setConfirme(false)}>Garder</button>
              <button onClick={effacer}>Tout effacer</button>
            </div>
          </>
        ) : (
          <button className="reglage" onClick={() => setConfirme(true)}>
            <span>Effacer mes favoris et réglages</span>
          </button>
        )}
        <a className="reglage" href="/mentions-legales">
          <span>Mentions légales et données personnelles</span>
        </a>
      </section>
    </main>
  );
}
