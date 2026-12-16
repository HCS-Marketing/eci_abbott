import { cookies } from "next/headers"
import { createHmac, timingSafeEqual } from "crypto"
import { getCountryLockForUsername, SESSION_MAX_AGE_MS } from "@/lib/country-lock"

export type SessionInfo =
  | { authenticated: false; countryLock: null }
  | { authenticated: true; username: string; countryLock: string[] | null }

const UNAUTHENTICATED: SessionInfo = { authenticated: false, countryLock: null }

/** Reads and validates the auth-token cookie. Returns the user and their country lock (null = all countries). */
export async function getSession(): Promise<SessionInfo> {
  const cookieStore = await cookies()
  const token = cookieStore.get("auth-token")?.value
  if (!token) return UNAUTHENTICATED

  const authSecret = process.env.AUTH_SECRET
  if (!authSecret) return UNAUTHENTICATED

  // Validate HMAC
  const lastDot = token.lastIndexOf(".")
  if (lastDot === -1) return UNAUTHENTICATED

  const payload  = token.substring(0, lastDot)
  const hmacHex  = token.substring(lastDot + 1)
  const expected = createHmac("sha256", authSecret).update(payload).digest()
  const given    = Buffer.from(hmacHex, "hex")
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return UNAUTHENTICATED

  // Check expiry — timestamp is the last segment of the payload
  const parts     = payload.split(".")
  const timestamp = parseInt(parts[parts.length - 1])
  const age       = Date.now() - timestamp
  if (isNaN(timestamp) || age > SESSION_MAX_AGE_MS || age < 0) return UNAUTHENTICATED

  // Extract username (everything before the timestamp)
  const username = parts.slice(0, -1).join(".").trim().toLowerCase()

  const countryLock = getCountryLockForUsername(username)

  return { authenticated: true, username, countryLock }
}
