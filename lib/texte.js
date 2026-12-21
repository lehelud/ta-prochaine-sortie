// Normalisation de textes partagée par le classement, le dédoublonnage et le géocodage.
export function sansAccents(t) {
  return String(t ?? "")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/[’‘`]/g, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normVille(v) {
  return sansAccents(v)
    .replace(/\s*\(.*?\)\s*/g, " ")
    .replace(/\bcedex\b.*$/, "")
    .replace(/\bsaint(e?)\b/g, "st$1")
    .replace(/[^a-z]/g, "");
}

const BRUIT =
  /\b(concerts?|tournee|spectacle|theatre|exposition|expo|en concert|premiere partie|1re partie|1ere partie|guests?|complet|annule|reporte|report|humour|festival|the|le|la|les|l|de|du|des|d|et|a|au|aux|en|un|une)\b/g;

export function normTitre(t) {
  return sansAccents(t)
    .replace(/\+ .*$/, "") // « + première partie »
    .replace(/[^a-z0-9]+/g, " ")
    .replace(BRUIT, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bigrammes(t) {
  const m = new Map();
  for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) || 0) + 1);
  return m;
}

// Coefficient de Dice : 1 = identique, 0 = rien en commun.
export function similarite(a, b) {
  const x = a.replace(/ /g, "");
  const y = b.replace(/ /g, "");
  if (x === y) return x ? 1 : 0;
  if (x.length < 2 || y.length < 2) return 0;
  const p = bigrammes(x);
  let commun = 0;
  for (const [g, n] of bigrammes(y)) commun += Math.min(n, p.get(g) || 0);
  return (2 * commun) / (x.length + y.length - 2);
}

export function distanceKm(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Date du jour à Paris (AAAA-MM-JJ), décalée de n jours.
export function jourParis(n = 0, maintenant = Date.now()) {
  return new Date(maintenant + n * 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}

export const joursEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
