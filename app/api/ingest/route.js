import { gunzipSync } from "node:zlib";
import { authorized } from "@/lib/auth";
import { enregistrer, nettoyerAnnonces } from "@/lib/releve";
import { SOURCES as SITES } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SOURCES = new Set(SITES.map((s) => s.nom).filter((n) => n !== "DATAtourisme"));

// Corps attendu : { releves: [{ source, evenements: [...], complet?, amorcage? }], annonces? }, compressé en gzip ou non.
export async function POST(req) {
  if (!(await authorized(req))) return Response.json({ error: "non autorisé" }, { status: 401 });
  let releves, genres, etats, annonces;
  try {
    const brut = Buffer.from(await req.arrayBuffer());
    const texte = brut[0] === 0x1f && brut[1] === 0x8b ? gunzipSync(brut, { maxOutputLength: 60_000_000 }) : brut;
    ({ releves, genres = {}, etats, annonces } = JSON.parse(texte.toString("utf8")));
    if (!Array.isArray(releves) || !releves.every((r) => SOURCES.has(r.source) && Array.isArray(r.evenements))) throw new Error("format");
    if (etats && !(Array.isArray(etats) && etats.every((x) => SOURCES.has(x.source)))) throw new Error("format");
  } catch {
    return Response.json({ error: "corps illisible" }, { status: 400 });
  }
  const r = await enregistrer(releves, genres, etats, nettoyerAnnonces(annonces));
  console.log("ingest", JSON.stringify(r));
  return Response.json(r);
}
