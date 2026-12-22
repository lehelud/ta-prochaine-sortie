import { ImageResponse } from "next/og";

// Android garde l'icône installée : si le dessin change, augmenter le « -v2 » dans manifest.js, layout.js et sw.js.
// Icônes PNG générées à la volée : icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
const FICHIERS = /^(icon-(192|512)|icon-maskable-512|apple-touch-icon)(-v\d+)?\.png$/;

export async function GET(_req, { params }) {
  const { file } = await params;
  if (!FICHIERS.test(file)) return new Response("introuvable", { status: 404 });
  const size = file.startsWith("apple") ? 180 : Number(file.match(/-(192|512)/)[1]);
  const maskable = file.includes("maskable");
  const rounded = !maskable && !file.startsWith("apple");
  const s = maskable ? 0.78 : 1;
  return new ImageResponse(
    (
      <div style={{ width: size, height: size, display: "flex", background: "#0f1b2d", borderRadius: rounded ? (112 * size) / 512 : 0 }}>
        <svg width={size} height={size} viewBox="0 0 512 512">
          <g transform={`translate(256 256) scale(${s}) translate(-256 -256)`}>
            {/* repère de localisation, comme l'appli jumelle, avec une note de musique */}
            <path d="M256 56 C166 56 96 126 96 216 C96 330 256 462 256 462 C256 462 416 330 416 216 C416 126 346 56 256 56 Z" fill="#ff8a2b" />
            <path d="M222 278 L222 146 L322 124 L322 252" stroke="#0f1b2d" strokeWidth="24" strokeLinejoin="round" fill="none" />
            <path d="M222 184 L322 162" stroke="#0f1b2d" strokeWidth="24" fill="none" />
            <ellipse cx="200" cy="280" rx="34" ry="26" fill="#0f1b2d" />
            <ellipse cx="300" cy="254" rx="34" ry="26" fill="#0f1b2d" />
          </g>
        </svg>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
