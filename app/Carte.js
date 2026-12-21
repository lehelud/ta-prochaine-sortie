"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { COULEUR, principale, quand, STATUTS } from "./format";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function bulle(p) {
  const e0 = p.evs[0];
  const titre = p.precis && p.evs.every((e) => e.lieu === e0.lieu) && e0.lieu ? `${e0.lieu}, ${e0.ville}` : e0.ville || e0.lieu;
  const lignes = p.evs.slice(0, 40).map((e) => {
    const st = STATUTS[e.statut];
    return `<li><i style="background:${COULEUR[principale(e)]}"></i><div><a href="${esc(e.liens[0][1])}" target="_blank" rel="noreferrer" class="${e.statut === "annule" ? "barre" : ""}">${esc(e.titre)}</a><small>${esc(quand(e))}${st ? ` · <b class="st-${e.statut}">${st}</b>` : ""}</small></div></li>`;
  });
  const reste = p.evs.length > 40 ? `<p>et ${p.evs.length - 40} autres, visibles dans la liste</p>` : "";
  return `<h4>${esc(titre)}</h4><p>${p.evs.length} événement${p.evs.length > 1 ? "s" : ""}</p><ul>${lignes.join("")}</ul>${reste}`;
}

/** Tous les événements filtrés, sans limite de rayon. Un point par lieu (~100 m), ou par commune si le lieu exact est inconnu. */
export default function Carte({ events, pos }) {
  const div = useRef(null);
  const carte = useRef(null);
  const calque = useRef(null);
  const L = useRef(null);
  const cadre = useRef(null);
  const dessiner = useRef(() => {});

  dessiner.current = () => {
    const Lf = L.current;
    if (!Lf || !carte.current) return;
    calque.current.clearLayers();
    const points = new Map();
    for (const e of events) {
      if (e.lat == null) continue;
      const k = `${e.lat.toFixed(3)}|${e.lon.toFixed(3)}`;
      if (!points.has(k)) points.set(k, { lat: e.lat, lon: e.lon, precis: e.precis, evs: [] });
      points.get(k).evs.push(e);
    }
    // les gros points d'abord : les petits restent cliquables par-dessus
    for (const p of [...points.values()].sort((a, b) => b.evs.length - a.evs.length)) {
      const n = {};
      p.evs.forEach((e) => (n[principale(e)] = (n[principale(e)] || 0) + 1));
      const dominante = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
      Lf.circleMarker([p.lat, p.lon], { radius: Math.min(6 + Math.sqrt(p.evs.length) * 1.6, 20), color: "#0f1b2d", weight: 1.5, fillColor: COULEUR[dominante], fillOpacity: 0.92 })
        .bindPopup(() => bulle(p), { maxWidth: 290, maxHeight: 320 })
        .addTo(calque.current);
    }
    if (pos) Lf.circleMarker([pos.lat, pos.lon], { radius: 7, color: "#fff", weight: 3, fillColor: "#2f7bff", fillOpacity: 1 }).bindTooltip("Votre position").addTo(calque.current);
    const sig = pos ? `${pos.lat}|${pos.lon}` : "bretagne";
    if (sig !== cadre.current) {
      cadre.current = sig;
      carte.current.setView(pos ? [pos.lat, pos.lon] : [48.1, -2.9], pos ? 10 : 8);
    }
  };

  useEffect(() => {
    let fini = false;
    import("leaflet").then((m) => {
      if (fini || carte.current) return;
      L.current = m.default || m;
      carte.current = L.current.map(div.current, { preferCanvas: true, zoomControl: false }).setView([48.1, -2.9], 8);
      L.current.control.zoom({ position: "topright" }).addTo(carte.current);
      L.current
        .tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' })
        .addTo(carte.current);
      calque.current = L.current.layerGroup().addTo(carte.current);
      dessiner.current();
    });
    return () => {
      fini = true;
      carte.current?.remove();
      carte.current = null;
    };
  }, []);

  useEffect(() => dessiner.current(), [events, pos?.lat, pos?.lon]);

  return <div ref={div} className="carte" role="application" aria-label="Carte des sorties" />;
}
