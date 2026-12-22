export default function manifest() {
  return {
    name: "Ta prochaine sortie",
    short_name: "Ta sortie",
    description: "Concerts, spectacles, expos et fest-noz en Bretagne, avec alerte dès qu'une sortie qui vous plaît est annoncée.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0f1b2d",
    theme_color: "#0f1b2d",
    lang: "fr",
    icons: [
      { src: "/icons/icon-192-v2.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512-v2.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512-v2.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
