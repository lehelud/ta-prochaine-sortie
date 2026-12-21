import * as webpush from "web-push";
import { readCles, readSubs, writeCles, writeSubs } from "./store.js";

// Clés VAPID : variables d'environnement si elles existent, sinon générées une fois et gardées dans le Blob privé.
let cles;
export async function clesPush() {
  if (cles) return cles;
  if (process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)
    return (cles = { publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY });
  let c = await readCles();
  if (!c) {
    await writeCles(webpush.generateVAPIDKeys());
    c = await readCles(); // relecture : si deux appels se croisent, tous gardent la même clé
  }
  return (cles = c);
}

const HOTES = /(^|\.)(googleapis\.com|push\.apple\.com|mozilla\.com|windows\.com)$/;
export function endpointOk(u) {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && u.length < 1000 && HOTES.test(x.hostname);
  } catch {
    return false;
  }
}

export async function envoyer(sub, message) {
  const c = await clesPush();
  return webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(message), {
    TTL: 24 * 3600,
    vapidDetails: { subject: process.env.VAPID_SUBJECT || "https://ta-prochaine-sortie.vercel.app", ...c },
  });
}

/** `preparer(sub)` renvoie [{ cle?, message }] ; une clé déjà envoyée n'est jamais renvoyée. */
export async function diffuser(preparer) {
  const lot = await readSubs();
  let envoyes = 0;
  const faits = {};
  const morts = [];
  await Promise.all(
    Object.values(lot.subs).map(async (sub) => {
      for (const { cle, message } of preparer(sub)) {
        if (cle && sub.alertes?.includes(cle)) continue;
        try {
          await envoyer(sub, message);
          envoyes++;
          if (cle) (faits[sub.endpoint] ||= []).push(cle);
        } catch (e) {
          if (e?.statusCode === 404 || e?.statusCode === 410) return void morts.push(sub.endpoint);
          console.error("push", e?.statusCode || e?.message);
        }
      }
    }),
  );
  if (morts.length || Object.keys(faits).length) {
    const frais = await readSubs(); // un abonné a pu changer ses réglages pendant l'envoi
    morts.forEach((e) => delete frais.subs[e]);
    for (const [e, k] of Object.entries(faits)) if (frais.subs[e]) frais.subs[e].alertes = [...(frais.subs[e].alertes || []), ...k].slice(-300);
    await writeSubs(frais);
  }
  return envoyes;
}
