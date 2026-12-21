// Géocodeur public (Base Adresse Nationale). L'ancienne adresse du service sert de secours.
const SERVICES = ["https://data.geopf.fr/geocodage/search", "https://api-adresse.data.gouv.fr/search/"];

export async function chercherAdresse(q, limite = 5) {
  let erreur;
  for (const s of SERVICES) {
    try {
      const u = new URL(s);
      u.searchParams.set("q", q);
      u.searchParams.set("limit", String(limite));
      const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()).features || [];
    } catch (e) {
      erreur = e;
    }
  }
  throw erreur;
}
