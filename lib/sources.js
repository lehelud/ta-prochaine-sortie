// Sites suivis et règles pour juger s'ils répondent encore.
export const SALLES = ["Le Liberté", "Antipode", "TNB", "Opéra de Rennes", "Ubu", "Le Grand Logis", "L'EMC2"];
export const SOURCES = [
  { nom: "Le Liberté", url: "https://leliberte.fr/spectacles/", role: "Salle de Rennes : Le Liberté et L'Étage", max: 13 },
  { nom: "Antipode", url: "https://antipode-rennes.fr/agenda", role: "Salle de Rennes", max: 13 },
  { nom: "TNB", url: "https://www.t-n-b.fr/programmation", role: "Théâtre national de Bretagne, à Rennes (spectacles)", max: 13 },
  { nom: "Opéra de Rennes", url: "https://www.opera-rennes.fr/fr/programmation", role: "Salle de Rennes et ses concerts hors les murs", max: 13 },
  { nom: "Ubu", url: "https://www.lestrans.com/saison-ubu/agenda_ubu/", role: "Salle de Rennes, agenda tenu par les Trans Musicales", max: 13 },
  { nom: "Le Grand Logis", url: "https://legrandlogis-bruz.fr/programmation/", role: "Salle de Bruz", max: 13 },
  { nom: "L'EMC2", url: "https://www.lemc2.com/agenda/", role: "Salle de Saint-Grégoire", max: 13 },
  { nom: "Tourisme Rennes", url: "https://www.tourisme-rennes.com/sortir/", role: "Rennes et ses environs, avec salles et prix", max: 13 },
  { nom: "Fest.fr", url: "https://www.fest.fr/", role: "Concerts, spectacles et fest-noz, lu par morceaux sur plusieurs jours", max: 13 },
  { nom: "Tourisme Bretagne", url: "https://www.tourismebretagne.com/preparer-mon-sejour/agenda/", role: "Agenda régional", max: 13 },
  { nom: "DATAtourisme", url: "https://www.datatourisme.fr/", role: "Offices de tourisme, une fois par jour", max: 30 },
  { nom: "Stade Rennais", url: "https://www.stade-rennais-online.com/", role: "Matchs à domicile (openfootball) et annonces de billetterie (Stade Rennais Online)", max: 13 },
  { nom: "Cinémas indépendants", url: "https://www.data.gouv.fr/datasets/programmation-des-cinemas-independants/", role: "Séances des cinémas adhérents au SCARE, sans les multiplexes", max: 13 },
  { nom: "OpenAgenda", url: "https://openagenda.com/", role: "Agendas des communes et des lieux", inactif: "Demande une clé gratuite, pas encore fournie" },
  { nom: "Infoconcert", url: "https://www.infoconcert.com/", role: "Concerts", inactif: "Le site refuse les robots (erreur 403)" },
  { nom: "Spectable", url: "https://www.spectable.com/", role: "Concerts et spectacles", inactif: "Le site refuse les robots (erreur 403)" },
];

/** suivi = { maj: dernier relevé réussi, essai: dernière tentative, erreur, total } ; `max` = âge normal en heures. */
export function etatSource(src, suivi, maintenant = Date.now()) {
  if (!suivi?.maj && !suivi?.erreur) return { niveau: "inactif", libelle: src.inactif ? "Non connecté" : "En attente du premier relevé", detail: src.inactif };
  const age = suivi.maj ? (maintenant - Date.parse(suivi.maj)) / 3600000 : Infinity;
  const max = src.max || 13;
  if (age > max * 3) return { niveau: "panne", libelle: "Ne répond plus", detail: suivi.erreur || "Aucun relevé récent : la collecte automatique est peut-être arrêtée" };
  if (suivi.erreur) return { niveau: "alerte", libelle: "Dernier essai en échec", detail: `${suivi.erreur}. Nouvel essai au prochain passage, les sorties déjà relevées restent affichées.` };
  if (age > max) return { niveau: "alerte", libelle: "En retard", detail: "Le dernier relevé est plus ancien que prévu" };
  return { niveau: "ok", libelle: "Fonctionne" };
}
