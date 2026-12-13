import { createHmac, timingSafeEqual } from "node:crypto";

// The token in every CRM email's unsubscribe link: the person's id and a signature, so a link can't be edited to
// unsubscribe someone else. It never expires (old emails must keep working).

const b64 = (b: Buffer) => b.toString("base64url");
const sign = (id: string, secret: string) => createHmac("sha256", `unsubscribe:${secret}`).update(id).digest().subarray(0, 16);

export function unsubscribeToken(userId: string, secret: string): string {
  return `${b64(Buffer.from(userId))}.${b64(sign(userId, secret))}`;
}

/** The person's id, or null if the token was changed or isn't one of ours. */
export function readUnsubscribeToken(token: string | null | undefined, secret: string): string | null {
  if (!token || token.length > 200) return null;
  const [idPart, sigPart] = token.split(".");
  if (!idPart || !sigPart) return null;
  const id = Buffer.from(idPart, "base64url").toString("utf8");
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const given = Buffer.from(sigPart, "base64url");
  const want = sign(id, secret);
  return given.length === want.length && timingSafeEqual(given, want) ? id : null;
}
