// Contenu des notifications (fonctions pures, testées dans tests/).
import { correspond, dansZone } from "./filtre.js";
import { SOUS } from "./taxonomie.js";
import { jourParis } from "./texte.js";

const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const quand = (e) => {
  const d = new Date(`${e.date_debut}T12:00:00Z`);
  return `${JOURS[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
};
const ou = (e) => [e.lieu, e.ville].filter(Boolean).join(", ");
const heure = (h) => (h ? h.replace(":", "h").replace(/h00$/, "h") : "");

// Les séances de cinéma arrivent par dizaines chaque jour : pas d'alerte « nouveau », seulement les rappels des favoris.
export function messageNouveaux(nouveaux, sub) {
  const l = nouveaux.filter((e) => !e.permanent && !e.rubriques.some((x) => x === "srfc" || x === "seance") && correspond(e, sub.filtre) && (!sub.deps || !e.dep || sub.deps.includes(e.dep)) && dansZone(e, sub.zone));
  if (!l.length) return [];
  if (l.length === 1) return [{ message: { title: `Nouveau : ${l[0].titre}`, body: `${quand(l[0])} · ${ou(l[0])}`, url: "/?nouveaux=1", tag: "nouveaux" } }];
  const concerts = l.every((e) => e.rubriques.includes("musique"));
  const genre = concerts && SOUS.find((s) => s.code !== "actuelles" && l.every((e) => e.sous.includes(s.code)));
  const quoi = concerts ? `nouveaux concerts${genre ? ` ${genre.label.split(",")[0].toLowerCase()}` : ""}` : "nouvelles sorties";
  const corps = l.slice(0, 4).map((e) => `${e.titre} (${quand(e)}, ${e.ville || "Bretagne"})`);
  if (l.length > 4) corps.push(`et ${l.length - 4} de plus`);
  return [{ message: { title: `${l.length} ${quoi}${sub.zone ? " près de chez vous" : " en Bretagne"}`, body: corps.join("\n"), url: "/?nouveaux=1", tag: "nouveaux" } }];
}

export const heureParis = () => +new Date().toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }).slice(0, 2);

const favoris = (events, sub) => {
  const f = new Set(sub.favs || []);
  return f.size ? events.filter((e) => e.ids.some((i) => f.has(i))) : [];
};

const LIB = { complet: "Complet", annule: "Annulé", reporte: "Reporté" };
export function messagesStatut(events, avant, sub) {
  const ancien = new Map(avant.flatMap((e) => e.ids.map((i) => [i, e.statut || "inconnu"])));
  return favoris(events, sub)
    .filter((e) => LIB[e.statut] && e.ids.some((i) => ancien.has(i)) && !e.ids.some((i) => ancien.get(i) === e.statut))
    .map((e) => ({ cle: `${e.statut}|${e.ids[0]}`, message: { title: `${LIB[e.statut]} : ${e.titre}`, body: `${quand(e)} · ${ou(e)}`, url: "/?favoris=1", tag: `statut-${e.ids[0]}` } }));
}

export function messagesVeille(events, sub, demain = jourParis(1)) {
  return favoris(events, sub)
    .filter((e) => e.date_debut === demain && e.statut !== "annule" && e.statut !== "reporte")
    .map((e) => ({ cle: `veille|${e.ids[0]}|${demain}`, message: { title: `Demain : ${e.titre}`, body: [ou(e), (e.heures || [e.heure]).map(heure).join(" et ")].filter(Boolean).join(", "), url: "/?favoris=1", tag: `veille-${e.ids[0]}` } }));
}

const jourLong = (iso) => quand({ date_debut: iso });
const QUI = { vente: "Billetterie", pmr: "Places PMR" };

/** Billetterie du Stade Rennais, si l'abonné l'a demandée : date annoncée, veille, jour même, et articles sans date précise. */
export function messagesBilletterie(events, annonces, sub, auj = jourParis(), h = heureParis()) {
  if (!sub.srfc) return [];
  const demain = jourParis(1, Date.parse(`${auj}T12:00:00Z`));
  const l = annonces.map((a) => ({ cle: `srfc|${a.url}|${a.jour}`, message: { title: "Billetterie du Stade Rennais", body: a.titre, url: "/?srfc=1", tag: `srfc-${a.url.slice(-40)}` } }));
  for (const e of events) {
    if (!e.billetterie || !e.rubriques.includes("srfc")) continue;
    for (const [k, nom] of Object.entries(QUI)) {
      const j = e.billetterie[k];
      if (!j || j < auj) continue;
      const a = e.billetterie[`${k}_heure`] ? ` à ${heure(e.billetterie[`${k}_heure`])}` : "";
      const msg = (etape, corps) => l.push({ cle: `srfc|${etape}|${k}|${e.ids[0]}|${j}`, message: { title: `${nom} : ${e.titre}`, body: corps, url: "/?srfc=1", tag: `srfc-${k}-${e.ids[0]}` } });
      if (j === auj) {
        if (h >= 8) msg("jour", `Ouverture aujourd'hui${a}`);
      } else if (j === demain && h >= 16) msg("veille", `Ouverture demain${a}`);
      else msg("annonce", `Ouverture le ${jourLong(j)}${a}`);
    }
  }
  return l;
}
