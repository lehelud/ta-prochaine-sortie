// Dédoublonnage : un même événement vu sur plusieurs sites devient une seule fiche avec tous ses liens.
import { createHash } from "node:crypto";
import { SALLES } from "./sources.js";
import { classer } from "./taxonomie.js";
import { distanceKm, joursEntre, normTitre, normVille, sansAccents, similarite } from "./texte.js";

const GENERIQUES = new Set(["noel", "marche", "jazz", "musique", "danse", "soiree", "rencontre", "atelier", "visite", "fest noz", "fest deiz", "bal", "conte", "contes", "cinema", "cirque", "gospel", "rock"]);
// La salle elle-même fait foi, puis les billetteries ; l'ordre sert aussi à choisir la fiche principale.
const PRIORITE = [...SALLES, "Infoconcert", "Tourisme Rennes", "Spectable", "OpenAgenda", "DATAtourisme", "Tourisme Bretagne", "Fest.fr"];
const rang = (s) => (PRIORITE.indexOf(s) + 1 || 99);

export const idDe = (cle) => createHash("sha1").update(cle).digest("base64url").slice(0, 10);

const minutes = (h) => (h ? +h.slice(0, 2) * 60 + +h.slice(3, 5) : null);

const estSeance = (x) => x.rubriques.includes("seance");

function memeEvenement(a, b) {
  // une séance ne se confond ni avec la pièce du même nom, ni avec le même film dans une autre salle
  if (estSeance(a) || estSeance(b)) return false;
  if (a.date_debut !== b.date_debut) return false;
  if (a._ma !== null && b._ma !== null && Math.abs(a._ma - b._ma) > 60) return false;
  const memeVille = a._v && a._v === b._v;
  const proches = a.precis && b.precis && distanceKm(a, b) <= 0.3;
  if (!memeVille && !proches) return false;
  // deux fiches distinctes d'un même site sont en général deux événements : on n'accepte que les vrais doublons
  if (a.source === b.source) return a._t === b._t && a._t !== "" && a.heure === b.heure;
  if (!a._t || !b._t) return false;
  if (similarite(a._t, b._t) >= 0.8) return true;
  const [court, long] = a._t.length <= b._t.length ? [a._t, b._t] : [b._t, a._t];
  if (court.length >= 5 && !GENERIQUES.has(court) && ` ${long} `.includes(` ${court} `)) return true;
  // la salle abrège souvent (« Tutu » pour « Tutu - Chicos Mambo ») : même ville et même heure lèvent le doute
  if ((SALLES.includes(a.source) || SALLES.includes(b.source)) && memeVille && a._ma !== null && a._ma === b._ma && !GENERIQUES.has(court) && `${long} `.startsWith(`${court} `)) return true;
  const arts = (x) => (x.artistes || []).map(normTitre).filter((t) => t.length >= 4 && !GENERIQUES.has(t));
  return arts(a).some((t) => ` ${b._t} `.includes(` ${t} `)) || arts(b).some((t) => ` ${a._t} `.includes(` ${t} `));
}

const union = (l) => [...new Set(l.flat().filter(Boolean))];

function statutDe(membres) {
  for (const st of ["annule", "reporte", "complet"]) if (membres.some((m) => m.statut === st)) return st;
  return membres.find((m) => m.statut && m.statut !== "inconnu")?.statut || "inconnu";
}

export function regrouper(evenements, genres = {}) {
  const parDate = new Map();
  for (const e of evenements) {
    let cl = classer(e);
    if (!cl) continue;
    const g = cl.sous_rubriques[0] === "actuelles" && genres[normTitre(e.titre)];
    if (g) cl = classer({ ...e, description: g });
    const x = { ...e, ...cl, _t: normTitre(e.titre), _v: normVille(e.ville), _ma: minutes(e.heure) };
    if (!parDate.has(x.date_debut)) parDate.set(x.date_debut, []);
    parDate.get(x.date_debut).push(x);
  }
  detaillerPeriodes(parDate);
  propagerGenres([...parDate.values()].flat());
  const sortie = [];
  for (const liste of parDate.values()) {
    const groupes = [];
    liste.sort((a, b) => rang(a.source) - rang(b.source) || a.key.localeCompare(b.key));
    for (const e of liste) {
      const g = groupes.find((g) => g.some((m) => memeEvenement(m, e)));
      if (g) g.push(e);
      else groupes.push([e]);
    }
    sortie.push(...reunirSeances(groupes.map(fiche)));
  }
  return sortie.sort((a, b) => a.date_debut.localeCompare(b.date_debut) || (a.heure || "99").localeCompare(b.heure || "99") || a.titre.localeCompare(b.titre));
}

// Une salle annonce « du 28 au 30 janvier » ; si un autre site donne chaque séance, la période devient ces séances-là.
function detaillerPeriodes(parDate) {
  const tous = [...parDate.values()].flat();
  for (const p of tous.filter((e) => SALLES.includes(e.source) && e.date_fin)) {
    const seances = tous.filter((e) => e !== p && !SALLES.includes(e.source) && !estSeance(e) && !e.date_fin && e._v === p._v && e.date_debut >= p.date_debut && e.date_debut <= p.date_fin && similarite(e._t, p._t) >= 0.8);
    const jours = [...new Set(seances.map((e) => e.date_debut))];
    if (jours.length < 2) continue;
    parDate.set(p.date_debut, parDate.get(p.date_debut).filter((e) => e !== p));
    for (const j of jours) parDate.get(j).push({ ...p, key: `${p.key}|${j}`, date_debut: j, date_fin: null });
  }
}

// Le genre d'un artiste, connu grâce à une source, sert pour ses autres dates (« Concert - Léon Phal » → jazz).
function propagerGenres(evs) {
  const genres = new Map();
  for (const e of evs) {
    if (!e.rubriques.includes("musique") || e.sous_rubriques.includes("actuelles")) continue;
    for (const n of (e.artistes?.length === 1 ? e.artistes : []).map(normTitre)) if (n.length >= 4 && !GENERIQUES.has(n)) genres.set(n, e.sous_rubriques);
  }
  for (const e of evs) {
    if (!e.rubriques.includes("musique") || !e.sous_rubriques.includes("actuelles")) continue;
    const mots = e._t.split(" ");
    for (let i = 0; i < mots.length; i++)
      for (let j = i + 1; j <= Math.min(mots.length, i + 5); j++) {
        const g = genres.get(mots.slice(i, j).join(" "));
        // un nom d'un seul mot doit être le titre entier : « Rose » ne doit pas classer « La rose et le vent »
        if (g && (j - i > 1 || mots.length === 1)) e.sous_rubriques = g;
      }
  }
}

const memeLieu = (a, b) => !a.lieu || !b.lieu || normTitre(a.lieu) === normTitre(b.lieu) || (a.precis && b.precis && distanceKm(a, b) <= 0.3);

/** Plusieurs séances d'un même spectacle le même jour deviennent une seule fiche avec toutes ses heures (`heures`). */
export function reunirSeances(fiches) {
  const sortie = [];
  for (const f of [...fiches].sort((a, b) => (a.heure || "99").localeCompare(b.heure || "99"))) {
    // titre de film complet : « Dune » et « Dune, première partie » sont deux films
    const cle = estSeance(f) ? sansAccents : normTitre;
    const t = cle(f.titre);
    // une séance complète ou annulée garde sa propre fiche : l'autre est encore ouverte
    const g = t && sortie.find((x) => estSeance(x) === estSeance(f) && cle(x.titre) === t && normVille(x.ville) === normVille(f.ville) && x.date_debut === f.date_debut && (x.date_fin === f.date_fin || !x.date_fin || !f.date_fin) && x.statut === f.statut && memeLieu(x, f));
    if (!g) {
      sortie.push({ ...f });
      continue;
    }
    // une séance isolée et la période qui la contient : la période l'emporte
    if (!!g.date_fin !== !!f.date_fin) Object.assign(g, { date_fin: g.date_fin || f.date_fin, plusieurs: true });
    const heures = union([g.heures || g.heure, f.heure]).sort();
    if (heures.length > 1) g.heures = heures;
    g.ids = union([g.ids, f.ids]);
    for (const l of f.liens) if (!g.liens.some((x) => x[0] === l[0])) g.liens.push(l);
    if (!g.precis && f.precis) Object.assign(g, { lat: f.lat, lon: f.lon, precis: true });
    g.lieu ||= f.lieu;
    g.festival ||= f.festival;
    g.rubriques = union([g.rubriques, f.rubriques]);
    g.sous = union([g.sous, f.sous]);
    if (g.prix && f.prix) g.prix = { min: Math.min(g.prix.min, f.prix.min), max: Math.max(g.prix.max, f.prix.max) };
    else g.prix ||= f.prix;
    g.gratuit = (g.gratuit || f.gratuit) && !(g.prix?.min > 0);
    if (f.firstSeen < g.firstSeen) Object.assign(g, { firstSeen: f.firstSeen, initial: f.initial });
  }
  return sortie;
}

function fiche(m) {
  const p = m[0];
  const pos = m.find((x) => x.precis && x.lat != null) || m.find((x) => x.lat != null);
  let rubriques = union(m.map((x) => x.rubriques));
  if (rubriques.length > 1) rubriques = rubriques.filter((r) => r !== "autre");
  let sous = union(m.map((x) => x.sous_rubriques));
  if (sous.length > 1) sous = sous.filter((s) => s !== "actuelles");
  const festival = m.find((x) => x.festival)?.festival || null;
  if (festival && !rubriques.includes("festival")) rubriques.push("festival");
  const prix = m.map((x) => x.prix).filter(Boolean);
  const mins = prix.map((x) => x.min).filter((x) => x != null);
  const maxs = prix.map((x) => x.max).filter((x) => x != null);
  // une salle qui donne le jour et l'heure fait foi : ses autres dates ont leur propre fiche
  const fin = (SALLES.includes(p.source) && p.heure && !p.date_fin ? [p] : m).map((x) => x.date_fin).filter(Boolean).sort().at(-1) || null;
  const liens = [];
  for (const x of m) if (!liens.some((l) => l[0] === x.source)) liens.push([x.source, x.url]);
  const firstSeen = m.map((x) => x.firstSeen).sort()[0];
  return {
    ids: union(m.map((x) => idDe(x.key))),
    titre: p.titre,
    lieu: m.find((x) => x.lieu)?.lieu || null,
    ville: p.ville || m.find((x) => x.ville)?.ville || null,
    dep: p.departement || m.find((x) => x.departement)?.departement || null,
    lat: pos?.lat ?? null,
    lon: pos?.lon ?? null,
    precis: !!pos?.precis,
    date_debut: p.date_debut,
    heure: m.find((x) => x.heure)?.heure || null,
    date_fin: fin && fin > p.date_debut ? fin : null,
    rubriques,
    sous,
    festival,
    prix: mins.length ? { min: Math.min(...mins), max: Math.max(...maxs, ...mins) } : null,
    gratuit: prix.some((x) => x.gratuit) && !mins.some((x) => x > 0),
    statut: statutDe(m),
    permanent: m.some((x) => x.permanent) || (!!fin && joursEntre(p.date_debut, fin) >= 300),
    a_confirmer: m.some((x) => x.a_confirmer) || undefined,
    billetterie: m.find((x) => x.billetterie)?.billetterie || undefined,
    plusieurs: m.some((x) => x.plusieurs) || undefined,
    liens,
    firstSeen,
    // arrivé avec le tout premier relevé d'une source : ni badge, ni alerte
    initial: m.some((x) => x.initial && x.firstSeen === firstSeen) || undefined,
  };
}
