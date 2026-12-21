import { timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

// Deux façons d'autoriser /api/ingest :
//  1. jeton OIDC signé par GitHub Actions, émis pour le dépôt autorisé (aucun secret à copier) ;
//  2. secret partagé INGEST_SECRET (lancement manuel, serveur perso).
const ISSUER = "https://token.actions.githubusercontent.com";
export const AUDIENCE = "ta-prochaine-sortie";
const DEPOT = (process.env.ALLOWED_REPO || "lehelud/ta-prochaine-sortie").toLowerCase();
const jwks = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));

function secretOk(token) {
  const attendu = Buffer.from(process.env.INGEST_SECRET || "");
  const recu = Buffer.from(token);
  return attendu.length > 0 && attendu.length === recu.length && timingSafeEqual(attendu, recu);
}

async function githubOk(token) {
  if (token.split(".").length !== 3) return false;
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: ISSUER, audience: AUDIENCE });
    // branche principale seulement : une branche ou une pull request ne peut pas écrire
    return String(payload.repository || "").toLowerCase() === DEPOT && payload.ref === "refs/heads/main";
  } catch {
    return false;
  }
}

export async function authorized(req) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  return !!token && (secretOk(token) || (await githubOk(token)));
}
