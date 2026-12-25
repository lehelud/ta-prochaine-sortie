import { DEPARTEMENTS } from "@/lib/geo";
import { endpointOk } from "@/lib/push";
import { readSubs, writeSubs } from "@/lib/store";
import { RUBRIQUES, SOUS } from "@/lib/taxonomie";

export const dynamic = "force-dynamic";

const MAX_SUBS = 200;
const R = new Set(RUBRIQUES.map((x) => x.code));
const S = new Set(SOUS.map((x) => x.code));

export async function POST(req) {
  const b = await req.json().catch(() => null);
  if (!endpointOk(b?.endpoint) || typeof b?.keys?.p256dh !== "string" || typeof b?.keys?.auth !== "string" || b.keys.p256dh.length > 200 || b.keys.auth.length > 100)
    return Response.json({ error: "abonnement invalide" }, { status: 400 });
  const lot = await readSubs();
  const prev = lot.subs[b.endpoint];
  if (!prev && Object.keys(lot.subs).length >= MAX_SUBS) return Response.json({ error: "trop d'abonnements" }, { status: 429 });
  // position arrondie à ~1 km
  const z = b.zone;
  const zone =
    z && Number.isFinite(z.lat) && Number.isFinite(z.lon) && z.rayon > 0 && z.rayon <= 500
      ? { lat: Math.round(z.lat * 100) / 100, lon: Math.round(z.lon * 100) / 100, rayon: Number(z.rayon) }
      : null;
  const f = b.filtre;
  const filtre = f && Array.isArray(f.r) && Array.isArray(f.s) ? { r: f.r.filter((x) => R.has(x)), s: f.s.filter((x) => S.has(x)) } : null;
  const deps = Array.isArray(b.deps) ? b.deps.filter((d) => DEPARTEMENTS.includes(d)) : null;
  const favs = Array.isArray(b.favs) ? b.favs.filter((k) => typeof k === "string" && /^[\w-]{10}$/.test(k)).slice(0, 500) : [];
  lot.subs[b.endpoint] = { endpoint: b.endpoint, keys: { p256dh: b.keys.p256dh, auth: b.keys.auth }, zone, filtre, deps, favs, srfc: b.srfc === true, alertes: prev?.alertes || [] };
  await writeSubs(lot);
  return Response.json({ ok: true });
}

export async function DELETE(req) {
  const { endpoint } = await req.json().catch(() => ({}));
  const lot = await readSubs();
  if (endpoint && Object.hasOwn(lot.subs, endpoint)) {
    delete lot.subs[endpoint];
    await writeSubs(lot);
  }
  return Response.json({ ok: true });
}
