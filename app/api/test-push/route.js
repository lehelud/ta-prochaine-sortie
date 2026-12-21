import { envoyer } from "@/lib/push";
import { readSubs } from "@/lib/store";

export const dynamic = "force-dynamic";

// Notification de test, uniquement à l'appareil qui la demande.
export async function POST(req) {
  const { endpoint } = await req.json().catch(() => ({}));
  const { subs } = await readSubs();
  if (!endpoint || !Object.hasOwn(subs, endpoint)) return Response.json({ error: "non abonné" }, { status: 404 });
  try {
    await envoyer(subs[endpoint], { title: "Ta prochaine sortie", body: "Les notifications fonctionnent 🎶", url: "/" });
  } catch (e) {
    console.error("test push", e?.statusCode || e?.message);
    return Response.json({ error: "envoi refusé" }, { status: 502 });
  }
  return Response.json({ ok: true });
}
