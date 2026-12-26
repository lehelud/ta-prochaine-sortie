import assert from "node:assert/strict";
import { test } from "node:test";
import { lienAgenda } from "../lib/agenda.js";
import { messageNouveaux, messagesBilletterie, messagesStatut, messagesVeille } from "../lib/alertes.js";
import { convertir } from "../lib/datatourisme.js";
import { correspond } from "../lib/filtre.js";
import { regrouper } from "../lib/fusion.js";
import { etatSource } from "../lib/sources.js";
import { integrer, nettoyerAnnonces, noterEtats } from "../lib/releve.js";
import { classer } from "../lib/taxonomie.js";

const cl = (titre, categorie_source, x = {}) => classer({ titre, categorie_source, ...x });
const T1 = "2026-12-22T06:00:00.000Z";
const ev = (source, titre, x = {}) => ({ key: `${source}|${titre}|${x.heure || ""}${x.n || ""}`, source, url: "https://ex.fr/a", titre, ville: "Rennes", date_debut: "2027-02-20", heure: "20:30", firstSeen: T1, statut: "inconnu", ...x });

test("classement par libellé puis mots-clés", () => {
  assert.deepEqual(cl("Gauvain Sers", "Scène Française"), { rubriques: ["musique"], sous_rubriques: ["chanson"] });
  assert.deepEqual(cl("Novö Data", "Musique - Pop/Rock/Electro").sous_rubriques, ["rock"]);
  assert.deepEqual(cl("Concert à la bougie", "Musique - Traditionnelle, du monde").sous_rubriques, ["monde"]);
  assert.deepEqual(cl("Bagad de Lann-Bihoué", "Musique - Traditionnelle, du monde").sous_rubriques, ["trad"]);
  assert.deepEqual(cl("Grand fest-noz de Noël", "CulturalEvent|Concert").rubriques, ["fest-noz"]);
  assert.deepEqual(cl("Spectacle Humour \"Craquage\"", "TheaterEvent|CulturalEvent").rubriques, ["humour"]);
  assert.deepEqual(cl("Salon d'hiver - Peinture et sculpture", "EXPOSITION").rubriques, ["expo"]);
  assert.deepEqual(cl("Soirée électro-trad breton", "Concert").sous_rubriques.sort(), ["electro", "trad"]);
  assert.deepEqual(cl("Slift", "Concert").sous_rubriques, ["actuelles"]);
});
test("non culturel, cinéma ordinaire, jeune public", () => {
  for (const [t, c] of [["Marché hebdomadaire à Crac'h", "Market|SaleEvent"], ["Vide-greniers", "CulturalEvent"], ["Trail des Ebihens", "SportsEvent"], ["Gymnastique 3-5 ans", "Stages, Ateliers et Initiations"], ["Aquagym en mer", "SPORTS ET LOISIRS"]])
    assert.deepEqual(cl(t, c).rubriques, ["autre"], t);
  assert.equal(cl("Cinéma : Avatar 4", "ScreeningEvent"), null);
  assert.deepEqual(cl("Ciné plein air", "ScreeningEvent").rubriques, ["cinema"]);
  assert.deepEqual(cl("Théâtre \"Pinocchio\" pour enfants", "TheaterEvent").rubriques, ["spectacle", "jeune-public"]);
});
test("cas relevés dans les vraies données", () => {
  const D = "Concert|CulturalEvent|TheaterEvent|Exhibition";
  assert.deepEqual(cl("Veillée contée autour de la forêt", D).rubriques, ["spectacle"]);
  assert.deepEqual(cl("Marché de Noël de producteurs locaux", "Concert|CulturalEvent").rubriques, ["autre"]);
  assert.deepEqual(cl("Exposition - Tout Oser - Hommage à Raymond Hains", "Exhibition|SaleEvent").rubriques, ["expo"]);
  assert.deepEqual(cl("Le Trèfle - Casino de Pornic - Menu de Noël 2026", "CulturalEvent").rubriques, ["autre"]);
  assert.deepEqual(cl("Atelier Pâtisserie - Bento Cake", "Workshop").rubriques, ["autre"]);
  assert.deepEqual(cl("Cirque - Mon royaume pour un cheval", "CircusEvent").rubriques, ["cirque"]);
  assert.deepEqual(cl("Cinéma : projection d’un film d’animation & goûter", "Spectacles et Théâtre").rubriques, ["cinema"]);
  assert.equal(cl("Cinéma « Opération Père Noël »", "Spectacles et théâtre"), null);
  assert.deepEqual(cl("Après-midi dansant à Pornic", "Concert|DanceEvent").rubriques, ["danse"]);
  const g = regrouper([ev("Infoconcert", "Léon Phal", { artistes: ["Léon Phal"], categorie_source: "Jazz", date_debut: "2027-03-01" }), ev("DATAtourisme", "Concert - Léon Phal", { categorie_source: "Concert", ville: "Brest" })]);
  assert.deepEqual(g.map((x) => x.sous[0]), ["jazz", "jazz"]);
  const etat = { sources: {} };
  integrer(etat, { source: "Fest.fr", evenements: [{ ...ev("Fest.fr", "X"), key: "v", ville: "SAINT-MALO" }] }, T1);
  assert.equal(etat.sources["Fest.fr"].evenements.v.ville, "Saint-Malo");
  integrer(etat, { source: "DATAtourisme", evenements: [{ ...ev("DATAtourisme", "Complet - Concert - Et hop dans la Hotte"), key: "h" }] }, T1);
  assert.equal(etat.sources.DATAtourisme.evenements.h.statut, "complet");
});
test("dédoublonnage multi-sources", () => {
  const g = regrouper([
    ev("Infoconcert", "SLIFT", { categorie_source: "Rock", prix: { min: 25, max: 25 }, statut: "complet" }),
    ev("Spectable", "Slift + première partie", { heure: null, categorie_source: "Musique - Pop/Rock/Electro" }),
    ev("DATAtourisme", "Concert - Slift", { heure: "21:00", categorie_source: "Concert", lat: 48.1, lon: -1.7, precis: true }),
    ev("Fest.fr", "Loto du club", {}),
    ev("Spectable", "Gauvain Sers", { ville: "Vannes" }),
  ]);
  assert.equal(g.length, 3);
  const s = g.find((x) => /slift/i.test(x.titre));
  assert.deepEqual(s.liens.map((l) => l[0]), ["Infoconcert", "Spectable", "DATAtourisme"]);
  assert.equal(s.statut, "complet");
  assert.equal(s.precis, true);
  assert.deepEqual(s.sous, ["rock"]);
});
test("ne fusionne pas des événements différents", () => {
  assert.equal(regrouper([ev("Fest.fr", "Noël"), ev("Spectable", "Noël au château de Fougères")]).length, 2);
  assert.equal(regrouper([ev("Fest.fr", "Slift", { heure: "14:00" }), ev("Spectable", "Slift")]).length, 1);
  assert.equal(regrouper([ev("Spectable", "Casse-Noisette", { heure: "15:00" }), ev("Spectable", "Casse-Noisette", { heure: "20:00" })]).length, 1);
  assert.equal(regrouper([ev("Spectable", "Luc Arbogast", { n: 1 }), ev("Spectable", "Concert de Luc Arbogast", { n: 2 })]).length, 1);
});
test("filtre : genre décoché, attributs", () => {
  const e = { rubriques: ["musique", "festival"], sous: ["metal"] };
  assert.equal(correspond(e, { r: ["musique", "festival"], s: ["rock"] }), false);
  assert.equal(correspond(e, { r: ["festival"], s: [] }), true);
  assert.equal(correspond(e, null), true);
  assert.equal(correspond({ rubriques: ["autre"], sous: [] }, null), false);
});
test("arrivée silencieuse, badge ensuite, purge", () => {
  const etat = { sources: {} };
  const a = { ...ev("Spectable", "A"), key: "a" };
  integrer(etat, { source: "Spectable", evenements: [a] }, T1);
  assert.equal(etat.sources.Spectable.evenements.a.initial, true);
  integrer(etat, { source: "Spectable", evenements: [{ ...a, key: "b" }] }, "2026-12-23T06:00:00.000Z");
  assert.equal(etat.sources.Spectable.evenements.b.initial, false);
  assert.ok(etat.sources.Spectable.evenements.a);
  integrer(etat, { source: "Spectable", evenements: [{ ...a, key: "b" }] }, "2026-12-28T06:00:00.000Z");
  assert.ok(!etat.sources.Spectable.evenements.a);
});
test("messages push", () => {
  const e = (t, x = {}) => ({ ids: [t], titre: t, ville: "Rennes", lieu: "Antipode", date_debut: "2027-02-20", heure: "20:30", rubriques: ["musique"], sous: ["rock"], statut: "inconnu", lat: 48.1, lon: -1.7, ...x });
  const zone = { lat: 48.11, lon: -1.68, rayon: 20 };
  assert.match(messageNouveaux([e("A"), e("B")], { zone })[0].message.title, /^2 nouveaux concerts rock près/);
  assert.equal(messageNouveaux([e("A", { lat: 47.2, lon: -1.5 })], { zone }).length, 0);
  assert.equal(messageNouveaux([e("A")], { filtre: { r: ["expo"], s: [] } }).length, 0);
  assert.equal(messagesStatut([e("A", { statut: "complet" })], [e("A")], { favs: ["A"] }).length, 1);
  assert.equal(messagesStatut([e("A", { statut: "complet" })], [e("A", { statut: "complet" })], { favs: ["A"] }).length, 0);
  assert.equal(messagesVeille([e("Slift")], { favs: ["Slift"] }, "2027-02-20")[0].message.body, "Antipode, Rennes, 20h30");
});
test("export DATAtourisme", () => {
  const o = "https://www.datatourisme.fr/ontology/core#";
  const csv = `Nom_du_POI,Categories_de_POI,Latitude,Longitude,Adresse_postale,Code_postal_et_commune,Periodes_regroupees,Contacts_du_POI,Description,URI_ID_du_POI
"Les ""Luminéales"", Noël",${o}EntertainmentAndEvent|${o}CulturalEvent,48.11,-1.66,Rue,35000#Rennes,2026-11-27<->2027-01-03,#http://l.fr/,,https://d/1
Expo permanente,${o}EntertainmentAndEvent|${o}Exhibition,48.11,-1.66,Rue,35000#Rennes,2026-01-01<->2027-12-31,#,,https://d/2
Concert,${o}EntertainmentAndEvent|${o}Concert,,,Rue,29200#Brest,2026-01-01<->2026-01-01|2027-01-05<->2027-01-05|2027-01-06<->2027-01-06,#,"a
b",https://d/3
Hôtel,${o}PlaceOfInterest,48,-2,Rue,22000#Saint-Brieuc,,#,,https://d/4
Paris,${o}EntertainmentAndEvent,48,2,Rue,75001#Paris,2027-01-05<->2027-01-05,#,,https://d/5`;
  const l = convertir(csv, "2026-12-21");
  assert.equal(l.length, 4);
  assert.equal(l[0].titre, 'Les "Luminéales", Noël');
  assert.equal(l[0].url, "http://l.fr/");
  assert.equal(l[1].permanent, true);
  assert.deepEqual(l.slice(2).map((x) => x.date_debut), ["2027-01-05", "2027-01-06"]);
});
test("lien Google Agenda", () => {
  const q = (x) => new URL(lienAgenda({ titre: "Slift & co", ville: "Rennes", lieu: "Antipode", liens: [["Fest.fr", "https://f.fr/a?b=1&c=2"]], date_debut: "2027-02-20", ...x }, "2026-12-22")).searchParams;
  assert.equal(q({ heure: "20:30" }).get("dates"), "20270220T203000/20270220T223000");
  assert.equal(q({ heure: "23:00", date_debut: "2026-12-31" }).get("dates"), "20261231T230000/20270101T010000");
  assert.equal(q({}).get("dates"), "20270220/20270221");
  assert.equal(q({ date_fin: "2027-02-22" }).get("dates"), "20270220/20270223");
  assert.equal(q({ date_debut: "2026-10-01", date_fin: "2027-02-22" }).get("dates"), "20261222/20261223");
  assert.equal(q({}).get("text"), "Slift & co");
  assert.equal(q({}).get("details"), "Fest.fr : https://f.fr/a?b=1&c=2");
});
test("état des sources", () => {
  const t = Date.parse("2026-12-22T12:00:00Z");
  const il = (h) => new Date(t - h * 3600000).toISOString();
  const n = (x, s = { max: 13 }) => etatSource(s, x, t).niveau;
  assert.equal(n({ maj: il(3), essai: il(3) }), "ok");
  assert.equal(n({ maj: il(9), essai: il(3), erreur: "HTTP 503" }), "alerte");
  assert.equal(n({ maj: il(20) }), "alerte");
  assert.equal(n({ maj: il(50), erreur: "HTTP 503" }), "panne");
  assert.equal(n({ erreur: "HTTP 403" }), "panne");
  assert.equal(n(undefined, { inactif: "x" }), "inactif");
  const e = { sources: {} };
  noterEtats(e, [{ source: "Fest.fr", erreur: "HTTP 503" }], "a");
  noterEtats(e, [{ source: "Fest.fr", erreur: null }], "b");
  assert.deepEqual(e.suivi["Fest.fr"], { essai: "b" });
});

test("salles : la période devient les séances connues ailleurs", () => {
  const g = regrouper([
    ev("TNB", "Tourmente", { date_debut: "2027-01-29", date_fin: "2027-02-05", heure: null, categorie_source: "Danse" }),
    ev("Tourisme Rennes", "Tourmente", { n: 1, date_debut: "2027-01-29", heure: "20:00", categorie_source: "Danse" }),
    ev("Tourisme Rennes", "Tourmente", { n: 2, date_debut: "2027-01-30", heure: "18:00", categorie_source: "Danse" }),
  ]);
  assert.deepEqual(g.map((x) => [x.date_debut, x.heure, x.date_fin, x.liens.length]), [["2027-01-29", "20:00", null, 2], ["2027-01-30", "18:00", null, 2]]);
  assert.notDeepEqual(g[0].ids, g[1].ids);
});

test("plusieurs séances le même jour : une seule fiche", () => {
  const s = (heure, x = {}) => ev("Tourisme Rennes", "Lumière ! – Cie Casus Délires", { heure, lieu: "Le Grand Huit", ...x });
  const g = regrouper([s("18:00"), s("16:00"), s("16:00", { n: 9, ville: "Brest", lieu: "Le Quartz" })]);
  assert.deepEqual(g.filter((x) => x.ville === "Rennes").map((x) => [x.heure, x.heures, x.ids.length]), [["16:00", ["16:00", "18:00"], 2]]);
  assert.equal(g.length, 2);
  assert.equal(regrouper([s("18:00", { statut: "complet" }), s("16:00")]).length, 2);
  // une séance isolée et la période qui la contient
  const [p, ...reste] = regrouper([s("20:30"), s(null, { n: 2, date_fin: "2027-03-14" })]);
  assert.deepEqual([p.date_fin, p.plusieurs, reste.length], ["2027-03-14", true, 0]);
});

test("L'EMC2 : la salle complète et corrige les agendas généralistes", () => {
  const s = (titre, date_debut, heure, x = {}) => ev("L'EMC2", titre, { date_debut, heure, ville: "Saint-Grégoire", lieu: "L'EMC2", categorie_source: "Humour", n: date_debut, ...x });
  const f = (source, titre, date_debut, heure, x = {}) => ev(source, titre, { date_debut, heure, ville: "Saint-Grégoire", lieu: null, categorie_source: "Spectacles et théâtre", ...x });
  const g = regrouper([
    s("Louis Cattelat", "2027-02-13", "20:00"),
    s("Tutu", "2027-03-19", "20:30", { categorie_source: "Danse" }),
    f("Fest.fr", "Tutu - Chicos Mambo - Tournée", "2027-03-19", "20:30"),
    s("Chantons les Comedies", "2027-02-06", "20:30", { categorie_source: "Concert" }),
    s("Chantons les Comedies", "2027-02-07", "15:00", { categorie_source: "Concert" }),
    f("Tourisme Rennes", "Chantons les comédies", "2027-02-06", null, { date_fin: "2027-02-07" }),
  ]);
  assert.deepEqual(g.map((x) => [x.titre, x.date_debut, x.heure, x.date_fin, x.liens.length]), [["Chantons les Comedies", "2027-02-06", "20:30", null, 2], ["Chantons les Comedies", "2027-02-07", "15:00", null, 1], ["Louis Cattelat", "2027-02-13", "20:00", null, 1], ["Tutu", "2027-03-19", "20:30", null, 2]]);
  assert.deepEqual(g[2].rubriques, ["humour"]);
});

test("Stade Rennais : rubrique à part et alertes de billetterie", () => {
  const etat = { sources: {} };
  const m = { ...ev("Stade Rennais", "Stade Rennais - Lyon", { date_debut: "2027-02-06", heure: null, categorie_source: "Stade Rennais", a_confirmer: true, billetterie: { vente: "2027-01-14", vente_heure: "14:00", pmr: "n'importe quoi" } }), key: "l" };
  integrer(etat, { source: "Stade Rennais", evenements: [m] }, "2027-01-05T06:00:00.000Z");
  integrer(etat, { source: "Stade Rennais", evenements: [{ ...m, billetterie: { pmr: "2027-01-12" } }] }, "2027-01-05T12:00:00.000Z");
  const [f] = regrouper(Object.values(etat.sources["Stade Rennais"].evenements));
  assert.deepEqual([f.rubriques, f.a_confirmer, f.billetterie], [["srfc"], true, { vente: "2027-01-14", vente_heure: "14:00", pmr: "2027-01-12" }]);
  assert.equal(correspond(f, null), false);
  assert.equal(messageNouveaux([f], { filtre: { r: ["srfc"], s: [] } }).length, 0);
  const corps = (auj, h, a = []) => messagesBilletterie([f], a, { srfc: true }, auj, h).map((x) => `${x.message.title} | ${x.message.body}`);
  assert.deepEqual(messagesBilletterie([f], [], {}, "2027-01-05", 10), []);
  assert.deepEqual(corps("2027-01-05", 10), ["Billetterie : Stade Rennais - Lyon | Ouverture le jeu. 14 janv. à 14h", "Places PMR : Stade Rennais - Lyon | Ouverture le mar. 12 janv."]);
  assert.deepEqual(corps("2027-01-13", 17), ["Billetterie : Stade Rennais - Lyon | Ouverture demain à 14h"]);
  assert.deepEqual(corps("2027-01-14", 9), ["Billetterie : Stade Rennais - Lyon | Ouverture aujourd'hui à 14h"]);
  assert.deepEqual(corps("2027-01-14", 6), []);
  assert.deepEqual(corps("2027-01-15", 9), []);
  const cles = messagesBilletterie([f], [], { srfc: true }, "2027-01-05", 10).map((x) => x.cle);
  assert.deepEqual(cles, messagesBilletterie([f], [], { srfc: true }, "2027-01-06", 10).map((x) => x.cle)); // jamais renvoyée deux fois
  assert.deepEqual(nettoyerAnnonces([{ titre: "A", url: "https://pirate.fr/", jour: "2027-01-05" }, { titre: "B", url: "https://www.stade-rennais-online.com/b.html", jour: "2027-01-05" }]).map((a) => a.titre), ["B"]);
});

test("séances de cinéma : rubrique à part, masquée par défaut, sans alerte", () => {
  const c = (titre, heure, x = {}) => ev("Cinémas indépendants", titre, { heure, categorie_source: "Séance de cinéma", lieu: "Ciné A", n: x.lieu, ...x });
  const g = regrouper([
    c("Le Concert", "18:00"),
    c("Le Concert", "20:30"),
    c("Le Concert", "20:30", { lieu: "Ciné B" }),
    c("Dune", "20:30"),
    c("Dune, première partie", "20:30"),
    ev("TNB", "Le Concert", { categorie_source: "Théâtre", lieu: null }),
  ]);
  const s = g.filter((x) => x.rubriques.includes("seance"));
  assert.deepEqual(s.map((x) => [x.titre, x.lieu, x.heures || x.heure]).sort(), [["Dune, première partie", "Ciné A", "20:30"], ["Dune", "Ciné A", "20:30"], ["Le Concert", "Ciné A", ["18:00", "20:30"]], ["Le Concert", "Ciné B", "20:30"]]);
  assert.equal(g.length, 5);
  assert.ok(s.every((x) => !correspond(x, null) && !correspond(x, { r: ["cinema", "musique"], s: ["rock"] }) && correspond(x, { r: ["seance"], s: [] })));
  assert.equal(messageNouveaux(s, { filtre: { r: ["seance"], s: [] } }).length, 0);
});
