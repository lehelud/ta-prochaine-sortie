"use client";

import { useEffect, useRef, useState } from "react";
import { chercherAdresse } from "@/lib/adresse";
import { OPTIONNELLES } from "@/lib/filtre";
import { COULEUR, RUBRIQUES, SOUS } from "./format";
import { Ico } from "./Icones";

export const TOUT = { r: RUBRIQUES.map((x) => x.code).filter((c) => !OPTIONNELLES.includes(c)), s: SOUS.map((x) => x.code) };

export function Panneau({ titre, onFermer, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className="panneau" onCancel={(e) => (e.preventDefault(), onFermer())} onClick={(e) => e.target === ref.current && onFermer()} aria-label={titre}>
      <div className="contenu">
        <header>
          <h2>{titre}</h2>
          <button onClick={onFermer} aria-label="Fermer">
            {Ico.fermer}
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function Case({ coche, partiel, couleur, onChange, children, n }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.indeterminate = !!partiel;
  }, [partiel]);
  return (
    <label className="case">
      <input ref={ref} type="checkbox" checked={coche} onChange={onChange} style={{ accentColor: couleur || "var(--accent)" }} />
      {couleur ? <i style={{ background: couleur }} /> : null}
      <span>{children}</span>
      {n != null ? <small>{n}</small> : null}
    </label>
  );
}

export function Types({ filtre, setFiltre, compte }) {
  const [ouvert, setOuvert] = useState(true);
  const r = new Set(filtre.r);
  const s = new Set(filtre.s);
  const basculer = (code) => {
    if (code === "musique") {
      const plein = r.has("musique") && SOUS.every((x) => s.has(x.code));
      return setFiltre({ r: plein ? filtre.r.filter((x) => x !== code) : [...new Set([...filtre.r, code])], s: plein ? [] : TOUT.s });
    }
    setFiltre({ ...filtre, r: r.has(code) ? filtre.r.filter((x) => x !== code) : [...filtre.r, code] });
  };
  const basculerSous = (code) => {
    const ns = s.has(code) ? filtre.s.filter((x) => x !== code) : [...filtre.s, code];
    const nr = filtre.r.filter((x) => x !== "musique");
    setFiltre({ r: ns.length ? [...nr, "musique"] : nr, s: ns });
  };
  return (
    <>
      <div className="boutons">
        <button onClick={() => setFiltre({ ...TOUT, r: [...TOUT.r, ...OPTIONNELLES.filter((x) => r.has(x))] })}>Tout cocher</button>
        <button onClick={() => setFiltre({ r: [], s: [] })}>Tout décocher</button>
      </div>
      {RUBRIQUES.filter((x) => !OPTIONNELLES.includes(x.code)).map((x) =>
        x.code === "musique" ? (
          <div key={x.code}>
            <div className="deplie">
              <Case coche={r.has(x.code) && s.size > 0} partiel={r.has(x.code) && s.size > 0 && s.size < SOUS.length} couleur={x.couleur} onChange={() => basculer(x.code)} n={compte[x.code] || 0}>
                {x.label}
              </Case>
              <button className={ouvert ? "ouvert" : ""} onClick={() => setOuvert(!ouvert)} aria-expanded={ouvert} aria-label="Afficher les genres musicaux">
                {Ico.bas}
              </button>
            </div>
            {ouvert ? (
              <div className="sous">
                {SOUS.map((y) => (
                  <Case key={y.code} coche={r.has("musique") && s.has(y.code)} onChange={() => basculerSous(y.code)} n={compte[`s:${y.code}`] || 0}>
                    {y.label}
                  </Case>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <Case key={x.code} coche={r.has(x.code)} couleur={x.couleur} onChange={() => basculer(x.code)} n={compte[x.code] || 0}>
            {x.label}
          </Case>
        ),
      )}
      <hr />
      <Case coche={r.has("srfc")} couleur={COULEUR.srfc} onChange={() => basculer("srfc")} n={compte.srfc || 0}>
        Mêler les matchs du Stade Rennais aux autres sorties
      </Case>
      <Case coche={r.has("seance")} couleur={COULEUR.seance} onChange={() => basculer("seance")} n={compte.seance || 0}>
        Mêler les séances de cinéma aux autres sorties
      </Case>
      <Case coche={r.has("autre")} couleur={COULEUR.autre} onChange={() => basculer("autre")} n={compte.autre || 0}>
        Afficher aussi les autres sorties (sport, marchés, nature…)
      </Case>
    </>
  );
}

export function Position({ pos, setPos, recents, onChoix }) {
  const [q, setQ] = useState("");
  const [props, setProps] = useState([]);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (q.trim().length < 3) return setProps([]);
    let annule = false;
    const t = setTimeout(async () => {
      try {
        const f = await chercherAdresse(q.trim());
        if (annule) return;
        setProps(f.map((x) => ({ label: x.properties.label, lat: x.geometry.coordinates[1], lon: x.geometry.coordinates[0] })));
        setMsg(f.length ? "" : "Aucune adresse trouvée.");
      } catch {
        if (!annule) setMsg("Recherche d'adresse indisponible, réessayez dans un instant.");
      }
    }, 300);
    return () => {
      annule = true;
      clearTimeout(t);
    };
  }, [q]);
  const localiser = () => {
    if (!navigator.geolocation) return setMsg("La localisation n'est pas disponible sur cet appareil.");
    setMsg("Localisation en cours…");
    navigator.geolocation.getCurrentPosition(
      (p) => onChoix({ label: "Ma position", lat: p.coords.latitude, lon: p.coords.longitude }, false),
      () => setMsg("Localisation refusée ou impossible. Saisissez une adresse à la place."),
      { timeout: 12000, maximumAge: 600000 },
    );
  };
  return (
    <>
      <button className="principal" onClick={localiser}>
        {Ico.cible} Utiliser ma position
      </button>
      <input type="search" placeholder="Ou une adresse, une ville…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Adresse ou ville" />
      {msg ? (
        <p className="note" role="status">
          {msg}
        </p>
      ) : null}
      <ul className="choix">
        {(props.length ? props : recents).map((x) => (
          <li key={x.label}>
            <button onClick={() => onChoix(x, true)}>{x.label}</button>
          </li>
        ))}
      </ul>
      {pos ? (
        <button className="discret" onClick={() => setPos(null)}>
          Ne plus utiliser de position ({pos.label})
        </button>
      ) : null}
    </>
  );
}
