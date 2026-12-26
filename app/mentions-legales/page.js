import Entete from "../Entete";

export const metadata = { title: "Mentions légales · Ta prochaine sortie" };

const Lien = ({ href, children }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

export default function MentionsLegales() {
  return (
    <>
    <Entete Titre="p" />
    <main className="legal">
      <a href="/" className="retour">
        ← Retour aux sorties
      </a>
      <h1>Mentions légales</h1>
      <p className="maj">Dernière mise à jour : 25 décembre 2026</p>

      <h2>Éditeur</h2>
      <p>
        « Ta prochaine sortie » est un site personnel, édité à titre non professionnel par un particulier. Conformément à l&apos;article 1-1, II de la loi n° 2004-575 du 21 juin 2004 pour la
        confiance dans l&apos;économie numérique (LCEN), l&apos;éditeur a choisi de rester anonyme : ses éléments d&apos;identification ont été communiqués à l&apos;hébergeur.
      </p>
      <h2>Hébergeur</h2>
      <p>
        Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis. <Lien href="https://vercel.com">vercel.com</Lien>
      </p>

      <h2>Sources des événements</h2>
      <p>L&apos;appli est un index : elle affiche le titre, la date, le lieu et le prix d&apos;un événement, puis renvoie vers la page d&apos;origine. Elle ne reprend ni les textes ni les images des sites.</p>
      <ul>
        <li>
          <Lien href="https://www.data.gouv.fr/datasets/5b598be088ee387c0c353714/">DATAtourisme</Lien> (ADN Tourisme et offices de tourisme), sous Licence Ouverte 2.0, export mis à jour chaque jour.
        </li>
        <li>
          <Lien href="https://www.data.gouv.fr/datasets/programmation-des-cinemas-independants/">Programmation des cinémas indépendants</Lien> (Syndicat des Cinémas d&apos;Art, de Répertoire et d&apos;Essai), sous
          Licence Ouverte 2.0, mise à jour chaque jour.
        </li>
        <li>
          Agendas publics des salles : <Lien href="https://leliberte.fr/spectacles/">Le Liberté et L&apos;Étage</Lien>, <Lien href="https://antipode-rennes.fr/agenda">Antipode</Lien>,{" "}
          <Lien href="https://www.t-n-b.fr/programmation">Théâtre national de Bretagne</Lien>, <Lien href="https://www.opera-rennes.fr/fr/programmation">Opéra de Rennes</Lien>,{" "}
          <Lien href="https://legrandlogis-bruz.fr/programmation/">Le Grand Logis à Bruz</Lien>, <Lien href="https://www.lemc2.com/agenda/">L&apos;EMC2 à Saint-Grégoire</Lien> et{" "}
          <Lien href="https://www.lestrans.com/saison-ubu/agenda_ubu/">Ubu (Trans Musicales)</Lien>.
        </li>
        <li>
          Pages publiques de <Lien href="https://www.tourisme-rennes.com/sortir/">Tourisme Rennes</Lien>,{" "}
          <Lien href="https://www.tourismebretagne.com/preparer-mon-sejour/agenda/">Tourisme Bretagne</Lien> et <Lien href="https://www.fest.fr">Fest.fr</Lien>.
        </li>
        <li>
          Matchs du Stade Rennais : calendrier <Lien href="https://github.com/openfootball/football.json">openfootball</Lien> (domaine public) et annonces de billetterie repérées sur{" "}
          <Lien href="https://www.stade-rennais-online.com">Stade Rennais Online</Lien>. Ce site n&apos;a pas de lien avec le club.
        </li>
        <li>
          <Lien href="https://musicbrainz.org">MusicBrainz</Lien> pour le genre musical des artistes (données CC0 et CC BY-NC-SA).
        </li>
        <li>
          <Lien href="https://openagenda.com">OpenAgenda</Lien>, selon la licence de chaque agenda, lorsque cette source est active.
        </li>
      </ul>
      <p>« Ta prochaine sortie » n&apos;est affiliée à aucun de ces sites. Les marques citées appartiennent à leurs propriétaires.</p>

      <h2>Exactitude des informations</h2>
      <p>Les informations sont relevées et classées automatiquement. Vérifiez toujours l&apos;horaire, le prix et la disponibilité sur le site de l&apos;organisateur ou de la billetterie avant de vous déplacer.</p>

      <h2>Données personnelles</h2>
      <p>Pas de compte, pas de publicité, pas de mesure d&apos;audience, pas de cookie.</p>
      <ul>
        <li>
          <b>Sur votre appareil :</b> favoris, position ou adresse, rayon et types cochés. Effacer les données du site dans le navigateur les supprime.
        </li>
        <li>
          <b>Sur le serveur, seulement si vous activez les alertes :</b> l&apos;identifiant d&apos;abonnement fourni par votre navigateur, votre zone arrondie à environ 1 km, les types suivis, vos favoris et votre choix pour la billetterie du Stade Rennais. Ces
          données servent uniquement à envoyer les alertes et sont supprimées quand vous les désactivez.
        </li>
        <li>
          <b>Services appelés par votre navigateur :</b> l&apos;API Adresse de l&apos;État (l&apos;adresse que vous tapez), OpenStreetMap (fond de carte) et Pexels (photo d&apos;en-tête) reçoivent votre adresse IP, comme
          tout site web.
        </li>
      </ul>

      <h2>Crédits</h2>
      <p>
        Photo d&apos;en-tête : <Lien href="https://www.pexels.com/@vishnurnair/">Vishnu R Nair</Lien>, <Lien href="https://www.pexels.com/photo/people-at-concert-1105666/">Pexels</Lien>. Fond de carte : ©{" "}
        <Lien href="https://www.openstreetmap.org/copyright">contributeurs OpenStreetMap</Lien>. Communes et adresses : geo.api.gouv.fr et Base Adresse Nationale. Police : Inter.
      </p>
    </main>
    </>
  );
}
