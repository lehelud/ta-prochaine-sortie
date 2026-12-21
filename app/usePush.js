"use client";

import { useCallback, useEffect, useRef, useState } from "react";

function versOctets(b64) {
  const p = "=".repeat((4 - (b64.length % 4)) % 4);
  return Uint8Array.from(atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
const envoyer = (url, method, corps) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

/** Abonnement push ; `reglages` (zone, filtre, favoris) est renvoyé au serveur à chaque changement. */
export function usePush(reglages) {
  const [etat, setEtat] = useState({ possible: null, actif: false, occupe: false, msg: "" });
  const sub = useRef(null);
  const r = useRef(reglages);
  r.current = reglages;

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return setEtat((e) => ({ ...e, possible: false }));
    navigator.serviceWorker.register("/sw.js").then(async (reg) => {
      if (!("PushManager" in window) || !("Notification" in window)) return setEtat((e) => ({ ...e, possible: false }));
      sub.current = await reg.pushManager.getSubscription();
      setEtat((e) => ({ ...e, possible: true, actif: !!sub.current }));
    }, () => setEtat((e) => ({ ...e, possible: false })));
  }, []);

  const sig = JSON.stringify(reglages);
  useEffect(() => {
    if (!etat.actif || !sub.current) return;
    const t = setTimeout(() => envoyer("/api/subscribe", "POST", { ...sub.current.toJSON(), ...r.current }).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [sig, etat.actif]);

  const faire = useCallback(async (f) => {
    setEtat((e) => ({ ...e, occupe: true, msg: "" }));
    try {
      const x = await f();
      setEtat((e) => ({ ...e, occupe: false, ...x }));
    } catch (err) {
      setEtat((e) => ({ ...e, occupe: false, msg: err.message }));
    }
  }, []);

  const activer = () =>
    faire(async () => {
      if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications refusées. Autorisez-les dans les réglages du navigateur ou du téléphone.");
      const reg = await navigator.serviceWorker.ready;
      const rep = await fetch("/api/push-key");
      if (!rep.ok) throw new Error("Service d'alertes indisponible, réessayez plus tard.");
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: versOctets((await rep.json()).key) });
      const ok = await envoyer("/api/subscribe", "POST", { ...s.toJSON(), ...r.current });
      if (!ok.ok) {
        await s.unsubscribe();
        throw new Error("L'inscription aux alertes a échoué, réessayez plus tard.");
      }
      sub.current = s;
      return { actif: true, msg: "Alertes activées." };
    });
  const desactiver = () =>
    faire(async () => {
      const ok = await envoyer("/api/subscribe", "DELETE", { endpoint: sub.current?.endpoint });
      if (!ok.ok) throw new Error("La désactivation a échoué, réessayez.");
      await sub.current?.unsubscribe();
      sub.current = null;
      return { actif: false, msg: "Alertes désactivées, vos données sont supprimées du serveur." };
    });
  const tester = () =>
    faire(async () => {
      const x = await envoyer("/api/test-push", "POST", { endpoint: sub.current?.endpoint });
      if (!x.ok) throw new Error("L'envoi du test a échoué. Désactivez puis réactivez les alertes.");
      return { msg: "Notification de test envoyée." };
    });
  return { ...etat, activer, desactiver, tester };
}
