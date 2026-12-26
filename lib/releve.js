// Enregistre un ou plusieurs relevés de sources, regroupe, géocode et prévient les abonnés.
import { heureParis, messageNouveaux, messagesBilletterie, messagesStatut, messagesVeille } from "./alertes.js";
import { collecter, SOURCE as DATATOURISME } from "./datatourisme.js";
import { regrouper } from "./fusion.js";
import { geocoder } from "./geo.js";
import { diffuser } from "./push.js";
import { readEtat, readEvents, writeEtat, writeEvents } from "./store.js";
import { jourParis, normTitre, sansAccents } from "./texte.js";

// Un événement absent d'un passage (page en erreur) est gardé quelques jours. Fest.fr est lu par morceaux.
// Le programme des cinémas est complet à chaque passage : une séance retirée disparaît le lendemain.
const GARDE_JOURS = { "Fest.fr": 10, "Cinémas indépendants": 1 };
const DATE = /^\d{4}-\d\d-\d\d$/;
const texte = (v, n) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
const nombre = (v) => (Number.isFinite(v) ? v : null);

const HEURE = /^\d\d:\d\d$/;
// dates d'ouverture de la vente : tout public, abonnés, places PMR
function billetterieDe(b) {
  if (!b || typeof b !== "object") return null;
  const s = {};
  for (const k of ["vente", "abonnes", "pmr"]) {
    if (!DATE.test(b[k] || "")) continue;
    s[k] = b[k];
    if (HEURE.test(b[`${k}_heure`] || "")) s[`${k}_heure`] = b[`${k}_heure`];
  }
  if (/^https:\/\/www\.stade-rennais-online\.com\//.test(b.source || "")) s.source = b.source.slice(0, 300);
  return s;
}
export function nettoyerAnnonces(l) {
  return (Array.isArray(l) ? l : [])
    .filter((a) => texte(a?.titre, 1) && DATE.test(a.jour || "") && /^https:\/\/(www|forum)\.stade-rennais-online\.com\//.test(a.url || ""))
    .slice(0, 10)
    .map((a) => ({ titre: texte(a.titre, 160), url: a.url.slice(0, 300), jour: a.jour }));
}

const STATUTS = new Set(["en_vente", "complet", "annule", "reporte"]);
// les offices de tourisme l'écrivent dans le titre : « Complet - Concert … », « [ANNULÉ] … »
function statutDuTitre(t) {
  const m = sansAccents(t).match(/^\W*(complet|annule|reporte)e?s?\b\W|[([](complet|annule|reporte)e?s?[)\]]/);
  return m ? m[1] || m[2] : "inconnu";
}

// « RENNES » -> « Rennes », « LE VAL-SAINT-PÈRE » -> « Le Val-Saint-Père »
const villePropre = (v) => (v && v.length > 2 && v === v.toUpperCase() ? v.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : v);

export function nettoyer(e, source) {
  if (!e || !DATE.test(e.date_debut || "") || !texte(e.titre, 1) || !/^https?:\/\//.test(e.url || "") || !texte(e.key, 1)) return null;
  const p = e.prix;
  const lat = nombre(e.lat);
  const lon = nombre(e.lon);
  return {
    key: e.key.slice(0, 500),
    source,
    url: e.url.slice(0, 600),
    titre: texte(e.titre, 200),
    artistes: Array.isArray(e.artistes) ? e.artistes.map((a) => texte(a, 80)).filter(Boolean).slice(0, 15) : [],
    lieu: texte(e.lieu, 120),
    ville: villePropre(texte(e.ville, 80)),
    departement: /^\d\d$/.test(e.departement || "") ? e.departement : null,
    lat: lat != null && lon != null ? lat : null,
    lon: lat != null && lon != null ? lon : null,
    precis: !!e.precis && lat != null,
    date_debut: e.date_debut,
    heure: /^\d\d:\d\d$/.test(e.heure || "") ? e.heure : null,
    date_fin: DATE.test(e.date_fin || "") && e.date_fin > e.date_debut ? e.date_fin : null,
    festival: texte(e.festival, 120),
    categorie_source: texte(e.categorie_source, 300),
    description: texte(e.description, 300),
    prix: p && typeof p === "object" ? { min: nombre(p.min), max: nombre(p.max), gratuit: !!p.gratuit } : null,
    statut: STATUTS.has(e.statut) ? e.statut : statutDuTitre(e.titre),
    permanent: !!e.permanent,
    plusieurs: !!e.plusieurs,
    a_confirmer: !!e.a_confirmer,
    billetterie: billetterieDe(e.billetterie),
  };
}

/** Met à jour l'état d'une source. Fonction pure (hors modification de `etat`). */
export function integrer(etat, { source, evenements, complet, amorcage }, maintenant) {
  const premiere = !etat.sources[source];
  const s = (etat.sources[source] ||= { evenements: {} });
  const silencieux = premiere || !!amorcage;
  let recus = 0;
  let nouveaux = 0;
  for (const brut of evenements) {
    const e = nettoyer(brut, source);
    if (!e) continue;
    const prev = s.evenements[e.key];
    if (!prev) nouveaux++;
    recus++;
    // une date de vente déjà connue reste, même si le robot a perdu sa mémoire
    if (e.billetterie && prev?.billetterie) e.billetterie = { ...prev.billetterie, ...e.billetterie };
    // position déjà calculée : on la garde tant que la ville ne change pas
    if (e.lat == null && prev?.lat != null && prev.ville === e.ville) Object.assign(e, { lat: prev.lat, lon: prev.lon, departement: e.departement || prev.departement });
    s.evenements[e.key] = { ...e, firstSeen: prev?.firstSeen || maintenant, lastSeen: maintenant, initial: prev ? prev.initial : silencieux };
  }
  if (recus) s.maj = maintenant;
  const limite = new Date(Date.parse(maintenant) - (GARDE_JOURS[source] || 3) * 86400000).toISOString();
  const auj = jourParis(0, Date.parse(maintenant));
  for (const [k, e] of Object.entries(s.evenements)) {
    if ((e.date_fin || e.date_debut) < auj || e.lastSeen < limite || (complet && recus && e.lastSeen !== maintenant)) delete s.evenements[k];
  }
  return { recus, nouveaux, total: Object.keys(s.evenements).length };
}

const resumeSources = (etat) =>
  Object.fromEntries(
    [...new Set([...Object.keys(etat.sources), ...Object.keys(etat.suivi || {})])].map((n) => [n, { maj: etat.sources[n]?.maj, total: Object.keys(etat.sources[n]?.evenements || {}).length, ...etat.suivi?.[n] }]),
  );

// Liste publique : les champs vides sont omis, elle pèse un tiers de moins.
const alleger = (e) => Object.fromEntries(Object.entries(e).filter(([k, v]) => v != null && v !== false && !(k === "firstSeen" && e.initial) && !(k === "statut" && v === "inconnu")));

/** Note le résultat de la dernière tentative de chaque site, affiché dans la page Paramètres. */
export function noterEtats(etat, etats, maintenant) {
  etat.suivi ||= {};
  for (const { source, erreur } of etats) etat.suivi[source] = { essai: maintenant, ...(erreur ? { erreur: String(erreur).slice(0, 200) } : {}) };
}

export async function enregistrer(releves, genres = {}, etats = releves.map((r) => ({ source: r.source })), annonces = []) {
  const maintenant = new Date().toISOString();
  const [etat, avant] = await Promise.all([readEtat(), readEvents()]);
  const bilan = {};
  noterEtats(etat, etats, maintenant);
  for (const r of releves) bilan[r.source] = integrer(etat, r, maintenant);
  const bruts = Object.values(etat.sources).flatMap((s) => Object.values(s.evenements));
  await geocoder(bruts);
  // genre musical par titre, trouvé par le robot dans MusicBrainz
  for (const [t, g] of Object.entries(genres)) if (normTitre(t) && typeof g === "string") (etat.genres ||= {})[normTitre(t)] = g.slice(0, 120);
  const events = regrouper(bruts, etat.genres);
  await writeEtat(etat);
  await writeEvents({ updatedAt: maintenant, sources: resumeSources(etat), events: events.map(alleger) });

  const connus = new Set(avant.events.flatMap((e) => e.ids));
  const nouveaux = events.filter((e) => e.firstSeen === maintenant && !e.initial && !e.ids.some((i) => connus.has(i)));
  const envoyes = await diffuser((sub) => [...messageNouveaux(nouveaux, sub), ...messagesStatut(events, avant.events, sub), ...veilleSiSoir(events, sub), ...messagesBilletterie(events, annonces, sub)]);
  return { bilan, fiches: events.length, nouveaux: nouveaux.length, notifications: envoyes };
}

const veilleSiSoir = (events, sub) => (heureParis() >= 16 ? messagesVeille(events, sub) : []);

export async function rappels() {
  const { events } = await readEvents();
  return diffuser((sub) => [...messagesVeille(events, sub), ...messagesBilletterie(events, [], sub)]);
}

export const AGE_MAX_H = 20;
export const ageHeures = (iso) => (iso ? (Date.now() - Date.parse(iso)) / 3600000 : Infinity);

/** Relit l'export DATAtourisme s'il date de plus de 20 h (il est publié une fois par jour). */
export async function rafraichirSocle() {
  const { sources } = await readEvents();
  if (ageHeures(sources?.[DATATOURISME]?.maj) < AGE_MAX_H) return { ignore: "déjà à jour" };
  let evenements;
  try {
    evenements = await collecter();
  } catch (e) {
    console.error("collecte DATAtourisme", e);
    return enregistrer([], {}, [{ source: DATATOURISME, erreur: e.message }]);
  }
  return enregistrer([{ source: DATATOURISME, evenements, complet: true }]);
}
