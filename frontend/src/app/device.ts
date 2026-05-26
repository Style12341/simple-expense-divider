import { db } from "../db/database";

const DEVICE_IDENTITY_KEY = "self";

/** Get existing device identity, or create a new one on first launch */
export async function getOrCreateDeviceIdentity(): Promise<string> {
  const existing = await db.device_identity.get(DEVICE_IDENTITY_KEY);
  if (existing) {
    await db.device_identity.update(DEVICE_IDENTITY_KEY, {
      last_seen_at: new Date().toISOString(),
    });
    return existing.id;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.device_identity.put({
    id,
    first_seen_at: now,
    last_seen_at: now,
  });
  return id;
}

/** Generate a UUID v4 */
export function generateId(): string {
  return crypto.randomUUID();
}

/** Get current ISO timestamp */
export function nowISO(): string {
  return new Date().toISOString();
}
