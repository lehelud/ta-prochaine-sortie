// Source socle : export CSV quotidien DATAtourisme (Licence Ouverte 2.0), sans clé, alimenté par les offices de tourisme.
import { jourParis, joursEntre } from "./texte.js";

export const SOURCE = "DATAtourisme";
// Adresses stables data.gouv.fr (région Bretagne, région Pays de la Loire pour le 44)
const FICHIERS = ["ab746af8-d21a-42d1-acae-fdfb2e52ecd5", "56d437a7-eb0c-4c31-9138-539be94bc490"];
const DEPS = new Set(["22", "29", "35", "44", "56"]);
const MAX_DATES = 12;

export function* lireCsv(t) {
  let ligne = [];
  let champ = "";
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          champ += '"';
          i++;
        } else q = false;
      } else champ += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n") {
      ligne.push(champ.replace(/\r$/, ""));
      yield ligne;
      ligne = [];
      champ = "";
    } else champ += c;
  }
  if (champ || ligne.length) yield [...ligne, champ];
}

// « 2026-11-27<->2027-01-03|… » -> périodes encore à venir, triées
export function periodes(brut, auj) {
  return (brut || "")
    .split("|")
    .map((p) => p.match(/(\d{4}-\d\d-\d\d)<->(\d{4}-\d\d-\d\d)/))
    .filter((m) => m && m[2] >= auj)
    .map((m) => [m[1], m[2]])
    .sort((a, b) => a[0].localeCompare(b[0]));
}

export function convertir(texte, auj = jourParis()) {
  const lignes = lireCsv(texte.replace(/^\uFEFF/, ""));
  const entete = lignes.next().value || [];
  const col = Object.fromEntries(entete.map((n, i) => [n.trim(), i]));
  for (const n of ["Nom_du_POI", "Categories_de_POI", "Periodes_regroupees", "Code_postal_et_commune", "URI_ID_du_POI"])
    if (!(n in col)) throw new Error(`DATAtourisme : colonne ${n} absente (format modifié ?)`);
  const sortie = [];
  for (const l of lignes) {
    const v = (n) => (l[col[n]] || "").trim();
    const types = v("Categories_de_POI")
      .split("|")
      .map((u) => u.split(/[#/]/).pop())
      .filter(Boolean);
    if (!types.includes("EntertainmentAndEvent")) continue;
    const [cp = "", ville = ""] = v("Code_postal_et_commune").split("#");
    const dep = cp.slice(0, 2);
    if (!DEPS.has(dep)) continue;
    const per = periodes(v("Periodes_regroupees"), auj);
    if (!per.length) continue;
    const uri = v("URI_ID_du_POI");
    const lien = v("Contacts_du_POI").match(/https?:\/\/[^|\s#<>"]+/)?.[0];
    const lat = parseFloat(v("Latitude"));
    const lon = parseFloat(v("Longitude"));
    const base = {
      source: SOURCE,
      url: lien || uri,
      titre: v("Nom_du_POI"),
      lieu: v("Adresse_postale").split("#")[0] || null,
      ville,
      departement: dep,
      categorie_source: [...new Set(types)].filter((t) => t !== "EntertainmentAndEvent" && t !== "PointOfInterest").join("|"),
      description: v("Description").slice(0, 300),
    };
    if (!base.titre) continue;
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat > 46 && lat < 49.5 && lon > -5.5 && lon < -0.5) Object.assign(base, { lat, lon, precis: true });
    const fin = per.reduce((m, p) => (p[1] > m ? p[1] : m), per[0][1]);
    const toutLan = joursEntre(per[0][0], fin) >= 300;
    if (toutLan || per.length > MAX_DATES) {
      sortie.push({ ...base, key: `${SOURCE}|${uri}`, date_debut: per[0][0], date_fin: fin, permanent: toutLan, plusieurs: per.length > 1 });
    } else {
      for (const [d, f] of per) sortie.push({ ...base, key: `${SOURCE}|${uri}|${d}`, date_debut: d, date_fin: f > d ? f : null });
    }
  }
  return sortie;
}

export async function collecter() {
  const tout = [];
  for (const id of FICHIERS) {
    const r = await fetch(`https://www.data.gouv.fr/api/1/datasets/r/${id}`, { redirect: "follow", signal: AbortSignal.timeout(90000) });
    if (!r.ok) throw new Error(`DATAtourisme ${id} : HTTP ${r.status}`);
    tout.push(...convertir(await r.text()));
  }
  if (!tout.length) throw new Error("DATAtourisme : aucun événement lu");
  return tout;
}
