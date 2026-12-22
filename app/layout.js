import "@fontsource-variable/inter";
import "./globals.css";

export const metadata = {
  title: "Ta prochaine sortie",
  description: "Concerts, spectacles, expositions et fest-noz près de chez vous, en Bretagne.",
  appleWebApp: { capable: true, title: "Ta sortie", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192-v2.png", apple: "/icons/apple-touch-icon-v2.png" },
};

export const viewport = { themeColor: "#0f1b2d", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
