const PHOTO = "https://images.pexels.com/photos/1105666/pexels-photo-1105666.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=600&w=1200";

// En-tête commun à toutes les pages : photo de fond, nom de l'appli, boutons, puis recherche et filtres.
export default function Entete({ actions, children, Titre = "h1" }) {
  return (
    <header className="top">
      <img className="fond" src={PHOTO} alt="" fetchPriority="high" />
      <div className="rang">
        <a className="marque" href="/">
          <svg viewBox="0 0 24 24" className="logo" aria-hidden="true">
            <path d="M12 2a7.500 7.500 0 0 0-7.500 7.500C4.500 15 12 22 12 22s7.500-7 7.500-12.500A7.500 7.500 0 0 0 12 2z" fill="currentColor" />
            <path d="M10.500 12.500V7l4.500-1v5.500" stroke="#0f1b2d" strokeWidth="1.400" fill="none" />
            <circle cx="9.500" cy="12.500" r="1.400" fill="#0f1b2d" />
            <circle cx="14" cy="11.500" r="1.400" fill="#0f1b2d" />
          </svg>
          <Titre className="nom">
            Ta prochaine <span>sortie</span>
          </Titre>
        </a>
        {actions}
      </div>
      {children}
      <a className="credit" href="https://www.pexels.com/photo/people-at-concert-1105666/" target="_blank" rel="noreferrer">
        Photo Vishnu R Nair / Pexels
      </a>
    </header>
  );
}
