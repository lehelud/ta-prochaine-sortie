// Lien « Ajouter à Google Agenda » : ouvre un événement prérempli, que l'utilisateur vérifie puis enregistre.
import { joursEntre } from "./texte.js";

const plusJours = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const compact = (iso) => iso.replaceAll("-", "");

// les sources donnent rarement l'heure de fin : la durée est un réglage
export function lienAgenda(e, auj, duree = 2) {
  let debut = e.date_debut;
  let fin = e.date_debut;
  let note = "";
  if (e.date_fin) {
    // une expo de trois mois ne doit pas remplir trois mois d'agenda : on pose une seule journée, à déplacer
    if (!e.plusieurs && joursEntre(debut, e.date_fin) <= 10) fin = e.date_fin;
    else {
      debut = fin = debut > auj ? debut : auj;
      note = `${e.plusieurs ? "Certaines dates jusqu'au" : "Jusqu'au"} ${e.date_fin.split("-").reverse().join("/")} : choisissez votre jour.`;
    }
  }
  let dates;
  if (e.heure && !e.date_fin) {
    const [h, m] = e.heure.split(":").map(Number);
    const h2 = h + duree;
    const hm = (x) => `T${String(x % 24).padStart(2, "0")}${String(m).padStart(2, "0")}00`;
    dates = `${compact(debut)}${hm(h)}/${compact(h2 >= 24 ? plusJours(debut, 1) : debut)}${hm(h2)}`;
  } else dates = `${compact(debut)}/${compact(plusJours(fin, 1))}`; // journée entière, fin exclue
  const u = new URL("https://calendar.google.com/calendar/render");
  u.search = new URLSearchParams({
    action: "TEMPLATE",
    text: e.titre,
    dates,
    ctz: "Europe/Paris",
    location: [e.lieu, e.ville].filter(Boolean).join(", "),
    details: [note, ...e.liens.map(([s, l]) => `${s} : ${l}`)].filter(Boolean).join("\n"),
  }).toString();
  return u.href;
}
