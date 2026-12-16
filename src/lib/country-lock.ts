// Bloqueo de país por usuario. Única fuente para el middleware (Edge) y getSession (Node):
// no importar nada de Node acá.

// Slot-based country lock. Add new restricted users by slot number.
const COUNTRY_LOCK_BY_SLOT: Record<number, string[]> = {
  2: ["MX"],
  3: ["MX"],
  4: ["MX"],
  5: ["MX"],
  6: ["MX"],
  7: ["CO"],
  9: ["PE"],
  10: ["PE"],
  11: ["PE"],
  12: ["CO"],
  13: ["CO"],
  14: ["CO"],
  15: ["CO"],
  16: ["PE"],
}

// User-specific overrides for multi-country access.
const COUNTRY_LOCK_BY_USER: Record<string, string[]> = {
  "laura.jimenez1@abbott.com": ["MX", "CO"],
}

export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** Países permitidos para el usuario, o null si puede ver todos. */
export function getCountryLockForUsername(username: string): string[] | null {
  const normalized = username.trim().toLowerCase()
  const userLock = COUNTRY_LOCK_BY_USER[normalized]
  if (userLock && userLock.length > 0) return userLock

  for (const [slot, countries] of Object.entries(COUNTRY_LOCK_BY_SLOT)) {
    const slotUser = process.env[`USER_APP${slot}`]?.trim().toLowerCase()
    if (slotUser && slotUser === normalized) return countries
  }
  return null
}
