// Stockage Blob privé : rien n'est lisible publiquement, l'appli passe par ses routes API.
// Hors Vercel (développement local), on écrit dans ./.data/.
import { get, put } from "@vercel/blob";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const useBlob = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

async function readJson(nom, defaut) {
  const pathname = `data/${nom}.json`;
  if (!useBlob) {
    if (process.env.VERCEL) throw new Error("Stockage Blob non relié au projet");
    try {
      return JSON.parse(await readFile(path.join(".data", pathname), "utf8"));
    } catch {
      return defaut;
    }
  }
  const res = await get(pathname, { access: "private", useCache: false });
  if (!res?.stream) return defaut;
  return new Response(res.stream).json();
}

async function writeJson(nom, data) {
  const pathname = `data/${nom}.json`;
  if (!useBlob) {
    const f = path.join(".data", pathname);
    await mkdir(path.dirname(f), { recursive: true });
    return writeFile(f, JSON.stringify(data));
  }
  await put(pathname, JSON.stringify(data), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
}

// etat : relevés bruts par source { sources: { nom: { maj, evenements: { key: ev } } } }
export const readEtat = () => readJson("etat", { sources: {} });
export const writeEtat = (d) => writeJson("etat", d);
// evenements : fiches regroupées, servies telles quelles à l'appli
export const readEvents = () => readJson("evenements", { updatedAt: null, sources: {}, events: [] });
export const writeEvents = (d) => writeJson("evenements", d);
export const readSubs = () => readJson("abonnements", { subs: {} });
export const writeSubs = (d) => writeJson("abonnements", d);
export const readGeo = () => readJson("geo", { communes: null, maj: null, ban: {} });
export const writeGeo = (d) => writeJson("geo", d);
export const readCles = () => readJson("cles-push", null);
export const writeCles = (d) => writeJson("cles-push", d);
