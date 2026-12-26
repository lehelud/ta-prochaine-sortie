// Classement d'un événement dans la taxonomie commune (voir data/taxonomie.json).
import T from "../data/taxonomie.json" with { type: "json" };
import { sansAccents } from "./texte.js";

const re = (s) => new RegExp(s);
const TITRE = T.mots_titre.map((m) => ({ ...m, re: re(m.re) }));
const MUSIQUE = T.mots_musique.map((m) => ({ ...m, re: re(m.re) }));
const HORS = re(T.mots_hors);
const MARCHE = re(T.mots_marche);
const JEUNE = re(T.mots_jeune);
const CINE = re(T.mots_cinema_evenement);
const CODES = new Set(T.rubriques.map((r) => r.code));

// « Métal / Hard-Rock » et « metal, hard rock » désignent le même libellé : on compare sans ponctuation.
const canon = (t) => t.replace(/[^a-z0-9]/g, "");
const LIBELLES = new Map(Object.entries(T.libelles).map(([k, v]) => [canon(k), v]));

const FILM = /\bcinema\b|^cine\b|\bfilms?\b|court-?metrage/;
const NETS = new Set(["musique", "expo", "spectacle", "conference", "danse", "cirque", "atelier", "fest-noz", "humour"]);
const ATTRIBUTS = new Set(["jeune-public", "festival"]);

// Un libellé peut être composé (« Musique - Chanson », « Concert|CulturalEvent ») : on lit chaque morceau.
export function lireLibelles(brut) {
  const entier = sansAccents(brut);
  if (!entier) return [];
  const direct = LIBELLES.get(canon(entier));
  if (direct) return [direct];
  return entier
    .split(/\s*\|\s*|\s+-\s+/)
    .map((x) => LIBELLES.get(canon(x)))
    .filter(Boolean);
}

/** Renvoie { rubriques, sous_rubriques } ou null si l'événement est à écarter (séance de cinéma ordinaire). */
export function classer(ev) {
  // rubrique à part : le nom d'un adversaire ne doit rien classer d'autre
  if (sansAccents(ev.categorie_source) === "stade rennais") return { rubriques: ["srfc"], sous_rubriques: [] };
  // programme quotidien des cinémas indépendants : rubrique à part, un titre de film ne doit rien classer d'autre
  if (sansAccents(ev.categorie_source) === "seance de cinema") return { rubriques: ["seance"], sous_rubriques: [] };
  const titre = sansAccents(ev.titre);
  const texte = `${titre} ${sansAccents(ev.description)} ${sansAccents(ev.festival)}`;
  const r = new Set();
  const s = new Set();
  let hors = false;
  let defaut = [];

  // 1. libellé de la source
  for (const l of lireLibelles(ev.categorie_source)) {
    if (l.hors) hors = true;
    (l.r || []).forEach((x) => r.add(x));
    (l.s || []).forEach((x) => s.add(x));
    if (l.defaut) defaut = l.defaut;
  }
  const libelleClair = [...r].some((x) => x !== "jeune-public" && x !== "festival");

  // 2. mots-clés du titre : toujours pour les cas sûrs (fest-noz, humour), sinon seulement sans libellé clair
  const horsTitre = HORS.test(titre);
  const parTitre = new Set(TITRE.filter((m) => m.re.test(titre)).map((m) => m.r[0]));
  const net = [...parTitre].filter((x) => NETS.has(x));
  if (MARCHE.test(titre) && !net.length) {
    hors = true; // un marché avec animation musicale reste un marché
    r.clear();
  } else if (hors && !horsTitre && net.length) {
    hors = false; // « Exposition … » étiquetée aussi « vente » reste une exposition
  }
  // étiquettes multiples : le titre départage (« Veillée contée » étiquetée concert, atelier et spectacle)
  const communs = net.filter((x) => r.has(x));
  if (communs.length && r.size > communs.length) [...r].forEach((x) => !communs.includes(x) && !ATTRIBUTS.has(x) && r.delete(x));
  if (!libelleClair && horsTitre) hors = true;
  for (const m of TITRE) {
    if (!m.re.test(titre)) continue;
    if (m.force) {
      m.r.forEach((x) => r.add(x));
      if (m.r[0] === "fest-noz") ["musique", "danse", "fete"].forEach((x) => r.delete(x));
      hors = false;
    } else if (m.r[0] === "festival") r.add("festival");
    else if (!libelleClair && !hors) m.r.forEach((x) => r.add(x));
  }
  // un atelier de gym ou un marché de Noël ne sont pas des sorties culturelles
  if (horsTitre && !r.has("fest-noz") && !r.has("humour") && (r.has("atelier") || r.has("fete") || r.has("patrimoine")) && !["musique", "spectacle", "expo", "conference", "cirque"].some((x) => r.has(x))) hors = true;
  if (!r.size && !hors) defaut.forEach((x) => r.add(x));

  if (r.has("humour")) r.delete("spectacle");
  // « théâtre » au sens large ne doit pas masquer un événement déjà mieux classé
  if (r.has("patrimoine") && r.has("expo")) r.delete("patrimoine");
  if (!libelleClair && r.has("patrimoine") && (r.has("musique") || r.has("spectacle") || r.has("conference"))) r.delete("patrimoine");
  if (!libelleClair && r.has("fete") && (r.has("musique") || r.has("spectacle") || r.has("atelier") || r.has("expo"))) r.delete("fete");
  if (!libelleClair && r.has("atelier") && r.size > 1) [...r].forEach((x) => x !== "atelier" && x !== "jeune-public" && r.delete(x));

  // une séance annoncée comme « spectacle » par la source reste du cinéma
  if (FILM.test(titre) && !/cine[ -]?(concert|piano|spectacle)|theatre|musique de film/.test(titre) && (r.has("spectacle") || r.has("fete"))) {
    r.delete("spectacle");
    r.add("cinema");
  }

  // 3. cinéma : seulement les projections événementielles
  if (r.has("cinema") && !CINE.test(texte)) {
    r.delete("cinema");
    if (![...r].some((x) => x !== "jeune-public")) return null;
  }

  if (JEUNE.test(texte)) r.add("jeune-public");
  if (hors || ![...r].some((x) => x !== "jeune-public")) {
    if (!hors && r.has("jeune-public")) return { rubriques: ["jeune-public"], sous_rubriques: [] };
    return { rubriques: ["autre"], sous_rubriques: [] };
  }

  // 4. sous-rubriques musique
  if (r.has("musique")) {
    s.delete("actuelles");
    const parMots = new Set();
    for (const m of MUSIQUE) if (m.re.test(texte)) m.s.forEach((x) => parMots.add(x));
    // « Traditionnelle, du monde » : si le texte parle de Bretagne, c'est de la musique bretonne
    if (parMots.has("trad") && s.has("monde") && !parMots.has("monde")) s.delete("monde");
    // le libellé de la source prime ; le titre peut ajouter un genre précis
    if (s.size) for (const m of MUSIQUE) if (m.re.test(titre)) m.s.forEach((x) => s.add(x));
    if (!s.size) parMots.forEach((x) => s.add(x));
    if (!s.size) s.add("actuelles");
  } else s.clear();

  return { rubriques: [...r].filter((x) => CODES.has(x)), sous_rubriques: [...s] };
}

export const RUBRIQUES = T.rubriques;
export const SOUS = T.sous_rubriques;
