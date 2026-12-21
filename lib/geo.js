// Position des événements : liste officielle des communes (geo.api.gouv.fr, 5 appels pour les 5 départements),
// puis API Adresse (BAN) pour les anciennes communes et lieux-dits. Tout est gardé en cache.
import { chercherAdresse } from "./adresse.js";
import { readGeo, writeGeo } from "./store.js";
import { normVille } from "./texte.js";

export const DEPARTEMENTS = ["22", "29", "35", "44", "56"];
const MAX_BAN = 80;

async function chargerCommunes() {
  const listes = await Promise.all(
    DEPARTEMENTS.map(async (d) => {
      const r = await fetch(`https://geo.api.gouv.fr/departements/${d}/communes?fields=nom,centre,codesPostaux`, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`communes ${d} : HTTP ${r.status}`);
      return (await r.json()).map((c) => [normVille(c.nom), c.centre.coordinates[1], c.centre.coordinates[0], d, c.nom]);
    }),
  );
  return listes.flat();
}

async function ban(q, dep) {
  const f = (await chercherAdresse(dep ? `${q} ${dep}` : q)).find((x) => {
    const d = String(x.properties.postcode || "").slice(0, 2);
    return dep ? d === dep : DEPARTEMENTS.includes(d);
  });
  if (!f || f.properties.score < 0.45) return null;
  return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], dep: String(f.properties.postcode).slice(0, 2) };
}

/** Complète lat, lon et departement. Modifie les événements en place. */
export async function geocoder(evenements) {
  const cache = await readGeo();
  let change = false;
  const perime = !cache.maj || Date.now() - Date.parse(cache.maj) > 90 * 86400000;
  if (!cache.communes || perime) {
    try {
      cache.communes = await chargerCommunes();
      cache.maj = new Date().toISOString();
      change = true;
    } catch (e) {
      console.error("Liste des communes indisponible :", e.message);
    }
  }
  const index = new Map();
  for (const [n, lat, lon, dep] of cache.communes || []) {
    if (!index.has(n)) index.set(n, []);
    index.get(n).push({ lat, lon, dep });
  }
  const chercher = (ev) => {
    const l = index.get(normVille(ev.ville)) || [];
    // sans département, un nom porté par deux communes reste indéterminé
    return ev.departement ? l.find((c) => c.dep === ev.departement) : l.length === 1 ? l[0] : null;
  };
  const poser = (ev, c) => {
    ev.lat = c.lat;
    ev.lon = c.lon;
    ev.precis = false;
    ev.departement ||= c.dep;
  };
  const aChercher = new Map();
  for (const ev of evenements) {
    if (ev.lat != null && ev.lon != null) continue;
    if (!ev.ville) continue;
    const c = chercher(ev);
    if (c) {
      poser(ev, c);
      continue;
    }
    const k = `${normVille(ev.ville)}|${ev.departement || ""}`;
    if (k in cache.ban) cache.ban[k] && poser(ev, cache.ban[k]);
    else if (aChercher.has(k)) aChercher.get(k).push(ev);
    else aChercher.set(k, [ev]);
  }
  const travail = [...aChercher].slice(0, MAX_BAN);
  for (let i = 0; i < travail.length; i += 8) {
    await Promise.all(
      travail.slice(i, i + 8).map(async ([k, evs]) => {
        try {
          const c = await ban(evs[0].ville, evs[0].departement);
          cache.ban[k] = c;
          change = true;
          if (c) evs.forEach((ev) => poser(ev, c));
        } catch (e) {
          console.error("BAN", evs[0].ville, e.message); // sera retenté au prochain passage
        }
      }),
    );
  }
  if (change) await writeGeo(cache);
}
