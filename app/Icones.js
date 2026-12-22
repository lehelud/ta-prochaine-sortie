const S = ({ children, plein }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={plein ? "plein" : ""}>
    {children}
  </svg>
);
export const Ico = {
  liste: <S><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" /></S>,
  carte: <S><path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4zM9 4v13M15 7v13" /></S>,
  etoile: <S><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3z" /></S>,
  etoilePleine: <S plein><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3z" /></S>,
  cloche: <S><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9zM10 20a2.2 2.2 0 0 0 4 0" /></S>,
  lieu: <S><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z" /><circle cx="12" cy="9.500" r="2.500" /></S>,
  loupe: <S><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></S>,
  filtres: <S><path d="M4 6h16M7 12h10M10 18h4" /></S>,
  fermer: <S><path d="M6 6l12 12M18 6 6 18" /></S>,
  bas: <S><path d="m6 9 6 6 6-6" /></S>,
  agenda: <S><path d="M4 6.500h16v14H4zM4 10.500h16M8 3.500v5M16 3.500v5M12 13v5M9.500 15.500h5" /></S>,
  reglages: <S><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></S>,
  cible: <S><circle cx="12" cy="12" r="7" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></S>,
};
