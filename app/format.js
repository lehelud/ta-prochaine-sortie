import T from "@/data/taxonomie.json";

export const RUBRIQUES = T.rubriques;
export const SOUS = T.sous_rubriques;
export const LABEL = Object.fromEntries([...RUBRIQUES, ...SOUS].map((x) => [x.code, x.label]));
export const COULEUR = Object.fromEntries(RUBRIQUES.map((x) => [x.code, x.couleur]));
export const STATUTS = { complet: "Complet", annule: "Annulé", reporte: "Reporté" };

const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
export const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const MOIS_LONG = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export const jour = (iso) => new Date(`${iso}T12:00:00`);
export const jourSemaine = (iso) => JOURS[jour(iso).getDay()];
export const court = (iso, annee) => `${+iso.slice(8)} ${MOIS[+iso.slice(5, 7) - 1]}${annee ? ` ${iso.slice(0, 4)}` : ""}`;
export const heureFr = (h) => (h ? h.replace(":", "h").replace(/h00$/, "h") : "");

export function quand(e) {
  if (e.date_fin) return `du ${court(e.date_debut, e.date_debut.slice(0, 4) !== e.date_fin.slice(0, 4))} au ${court(e.date_fin, true)}${e.plusieurs ? ", certaines dates" : ""}`;
  return `${jourSemaine(e.date_debut)} ${court(e.date_debut, true)}${e.heure ? ` à ${(e.heures || [e.heure]).map(heureFr).join(" et ")}` : ""}`;
}

// La rubrique qui donne sa couleur : « festival » et « jeune public » sont des étiquettes, sauf si elles sont seules.
export const principale = (e) => e.rubriques.find((r) => r !== "jeune-public" && r !== "festival") || e.rubriques[0];

export function prixFr(e) {
  if (e.gratuit) return "Gratuit";
  if (!e.prix || e.prix.min == null) return null;
  const f = (x) => (Number.isInteger(x) ? `${x}` : x.toFixed(2).replace(".", ","));
  if (e.prix.min === 0 && !e.prix.max) return "Gratuit";
  return e.prix.max > e.prix.min ? `${f(e.prix.min)} à ${f(e.prix.max)} €` : `${f(e.prix.min)} €`;
}

export const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
