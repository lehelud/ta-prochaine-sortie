import { after } from "next/server";
import { ageHeures, rafraichirSocle } from "@/lib/releve";
import { SOURCE } from "@/lib/datatourisme";
import { readEvents } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

let dernierEssai = 0;

export async function GET() {
  const data = await readEvents();
  // Filet de sécurité : si la tâche quotidienne n'est pas passée, la première visite relance la collecte ouverte.
  if (ageHeures(data.sources?.[SOURCE]?.maj) > 30 && Date.now() - dernierEssai > 10 * 60000) {
    dernierEssai = Date.now();
    after(async () => {
      try {
        console.log("collecte", JSON.stringify(await rafraichirSocle()));
      } catch (e) {
        console.error("collecte DATAtourisme", e);
      }
    });
  }
  // liste en JSON compact ; le CDN la garde 10 min pour ne pas relire le stockage à chaque visite
  const cache = data.events.length ? "public, max-age=0, s-maxage=600, stale-while-revalidate=3600" : "no-store";
  return Response.json(data, { headers: { "Cache-Control": cache } });
}
