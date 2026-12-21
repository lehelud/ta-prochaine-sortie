import { rafraichirSocle, rappels } from "@/lib/releve";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Tâche quotidienne Vercel (voir vercel.json). Sans effet si elle est appelée deux fois :
// la collecte est ignorée quand elle a moins de 20 h et chaque rappel n'est envoyé qu'une fois.
export async function GET() {
  let socle;
  try {
    socle = await rafraichirSocle();
  } catch (e) {
    console.error("collecte DATAtourisme", e);
    socle = { erreur: true };
  }
  return Response.json({ socle, rappels: await rappels() });
}
