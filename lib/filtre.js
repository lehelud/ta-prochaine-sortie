// Règles de filtrage partagées par l'écran (liste, carte) et par les alertes push.
import { distanceKm } from "./texte.js";

const ATTRIBUTS = new Set(["jeune-public", "festival"]);

// Rubriques affichées seulement si on les coche : elles noieraient le reste.
export const OPTIONNELLES = ["seance", "srfc", "autre"];

/** filtre = { r: [rubriques cochées], s: [sous-rubriques musique cochées] } ; null = tout sauf les rubriques optionnelles. */
export function correspond(ev, filtre) {
  if (!filtre) return !ev.rubriques.every((x) => OPTIONNELLES.includes(x));
  const r = new Set(filtre.r);
  const s = new Set(filtre.s);
  if (ev.rubriques.includes("musique") && r.has("musique")) {
    if (ev.sous.some((x) => s.has(x))) return true;
    // genre décoché : l'étiquette « festival » ou « jeune public » ne suffit pas à faire réapparaître le concert
    return ev.rubriques.some((x) => x !== "musique" && !ATTRIBUTS.has(x) && r.has(x));
  }
  return ev.rubriques.some((x) => r.has(x));
}

export function dansZone(ev, zone) {
  if (!zone) return true;
  if (ev.lat == null) return false;
  return distanceKm(zone, ev) <= zone.rayon;
}
