import { memo } from "react";
import { lienAgenda } from "@/lib/agenda";
import { jourParis } from "@/lib/texte";
import { COULEUR, cap, court, heureFr, jourSemaine, LABEL, MOIS, principale, prixFr, STATUTS } from "./format";
import { Ico } from "./Icones";

const km = (d) => (d < 1 ? "< 1 km" : `${Math.round(d)} km`);

const ouvre = (b, k) => {
  const quand = `${jourSemaine(b[k])} ${court(b[k])}${b[`${k}_heure`] ? ` à ${heureFr(b[`${k}_heure`])}` : ""}`;
  return b[k] < jourParis() ? `ouverte depuis le ${quand}` : `ouvre le ${quand}`;
};

function Billetterie({ b }) {
  return (
    <p className="billetterie">
      <span>Vente : {b.vente ? ouvre(b, "vente") : "date d'ouverture non repérée"}</span>
      {b.abonnes ? <span>Abonnés : {ouvre(b, "abonnes")}</span> : null}
      <span>
        Places PMR :{" "}
        {b.pmr ? (
          ouvre(b, "pmr")
        ) : (
          <>
            date non publiée, <a href="mailto:billetterie@staderennais.fr">écrire au club</a>
          </>
        )}
      </span>
      {b.source ? (
        <a href={b.source} target="_blank" rel="noreferrer">
          Annonce ↗
        </a>
      ) : null}
      <a href="https://ticketix.fr/event/?club=stade-rennais" target="_blank" rel="noreferrer">
        Vérifier si la vente est ouverte (Ticketix) ↗
      </a>
    </p>
  );
}

function Evenement({ e, favori, nouveau, duree, onFavori, onLieu }) {
  const p = principale(e);
  const prix = prixFr(e);
  const st = STATUTS[e.statut];
  const enCours = e.date_fin && !e.plusieurs;
  const genres = e.sous.filter((s) => s !== "actuelles");
  return (
    <article className={`ev ${e.statut || ""}`} style={{ "--c": COULEUR[p] }}>
      <time dateTime={e.date_debut} className="date">
        <span>{jourSemaine(e.date_debut)}</span>
        <b>{+e.date_debut.slice(8)}</b>
        <span>{MOIS[+e.date_debut.slice(5, 7) - 1]}</span>
      </time>
      <div className="corps">
        <h3>
          <a href={e.liens[0][1]} target="_blank" rel="noreferrer">
            {e.titre}
          </a>
        </h3>
        <p className="ou">
          {e.lieu ? (
            <button className="lien" onClick={() => onLieu(e)} title="Toutes les dates de ce lieu">
              {e.lieu}
            </button>
          ) : null}
          {e.lieu && e.ville ? " · " : ""}
          {e.ville}
          {e.dep ? ` (${e.dep})` : ""}
          {e.dist != null ? <span className="dist"> · {km(e.dist)}</span> : null}
        </p>
        <p className="infos">
          {st ? <b className={`st-${e.statut}`}>{st}</b> : null}
          {e.date_fin ? (
            <span>
              {enCours ? "jusqu'au" : "certaines dates jusqu'au"} {court(e.date_fin, true)}
            </span>
          ) : e.a_confirmer ? (
            <span>date et heure à confirmer</span>
          ) : e.heure ? (
            <span>{(e.heures || [e.heure]).map(heureFr).join(" · ")}</span>
          ) : null}
          {prix ? <span className={prix === "Gratuit" ? "gratuit" : ""}>{prix}</span> : null}
          {nouveau ? <span className="nouveau">Nouveau</span> : null}
        </p>
        {e.billetterie && e.date_debut >= jourParis() ? <Billetterie b={e.billetterie} /> : null}
        <p className="tags">
          {e.rubriques
            .filter((r) => !(r === "festival" && e.festival))
            .map((r) => (
              <span key={r} style={{ "--c": COULEUR[r] }}>
                {LABEL[r]}
              </span>
            ))}
          {genres.map((s) => (
            <span key={s} className="genre">
              {LABEL[s]}
            </span>
          ))}
          {e.festival ? <span style={{ "--c": COULEUR.festival }}>{cap(e.festival.toLowerCase())}</span> : null}
        </p>
        <p className="liens">
          {e.statut === "annule" ? null : e.heures && !e.date_fin ? (
            <span className="agenda">
              {Ico.agenda} Agenda :
              {e.heures.map((h) => (
                <a key={h} href={lienAgenda({ ...e, heure: h }, jourParis(), duree)} target="_blank" rel="noreferrer" aria-label={`Ajouter la séance de ${heureFr(h)} à l'agenda`}>
                  {heureFr(h)}
                </a>
              ))}
            </span>
          ) : (
            <a className="agenda" href={lienAgenda(e, jourParis(), duree)} target="_blank" rel="noreferrer">
              {Ico.agenda} Ajouter à l&apos;agenda
            </a>
          )}
          {e.liens.map(([s, u]) => (
            <a key={s} href={u} target="_blank" rel="noreferrer">
              {s} ↗
            </a>
          ))}
        </p>
      </div>
      <button className={`fav ${favori ? "on" : ""}`} aria-pressed={favori} aria-label={favori ? "Retirer des favoris" : "Ajouter aux favoris"} onClick={() => onFavori(e)}>
        {favori ? Ico.etoilePleine : Ico.etoile}
      </button>
    </article>
  );
}
export default memo(Evenement);
