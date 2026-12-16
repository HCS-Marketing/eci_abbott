import { NextRequest, NextResponse } from "next/server"
import { getCountryLockForUsername, SESSION_MAX_AGE_MS } from "@/lib/country-lock"

const PUBLIC_PATHS = ["/login", "/api/auth", "/api/admin/refresh-mvs"]

async function verifyToken(token: string): Promise<{ valid: boolean; username: string | null }> {
  // AUTH_SECRET es una variable plain-text en Vercel, accesible en Edge Runtime.
  // PASS_APP1 / USER_APP1 pueden ser Sensitive y solo las usa la API de login.
  const validPass = process.env.AUTH_SECRET
  if (!validPass) return { valid: false, username: null }

  const lastDot = token.lastIndexOf(".")
  if (lastDot === -1) return { valid: false, username: null }

  const payload = token.substring(0, lastDot)
  const hmacHex = token.substring(lastDot + 1)

  // Validate payload structure: username.timestamp
  const parts = payload.split(".")
  if (parts.length < 2) return { valid: false, username: null }
  const username = parts.slice(0, -1).join(".").trim().toLowerCase()
  const timestamp = parseInt(parts[parts.length - 1])
  if (isNaN(timestamp)) return { valid: false, username: null }

  // Reject tokens older than 7 days
  const age = Date.now() - timestamp
  if (age > SESSION_MAX_AGE_MS || age < 0) return { valid: false, username: null }

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(validPass),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    )

    const sigBytes = Uint8Array.from(
      (hmacHex.match(/.{2}/g) ?? []).map(b => parseInt(b, 16))
    )

    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      new TextEncoder().encode(payload)
    )
    return { valid, username: valid ? username : null }
  } catch {
    return { valid: false, username: null }
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  // Allow public paths (login page + auth API)
  if (PUBLIC_PATHS.some(p => pathname.startsWith(p))) {
    return NextResponse.next()
  }

  const token = req.cookies.get("auth-token")?.value

  if (!token) {
    return NextResponse.redirect(new URL("/login", req.url))
  }

  const auth = await verifyToken(token)
  if (!auth.valid) {
    const response = NextResponse.redirect(new URL("/login", req.url))
    response.cookies.set("auth-token", "", { maxAge: 0, path: "/" })
    return response
  }

  // Enforce country lock server-side for data APIs, even if query params are tampered.
  const countryLock = auth.username ? getCountryLockForUsername(auth.username) : null
  // Aplica a todas las APIs de datos (sos, search, provider, retail-media, ...).
  if (countryLock && countryLock.length > 0 && pathname.startsWith("/api/")) {
    const rewritten = req.nextUrl.clone()
    const requestedCountry = (req.nextUrl.searchParams.get("country") || "").trim().toUpperCase()
    const allowedCountries = countryLock.map(c => c.trim().toUpperCase())
    const effectiveCountry = allowedCountries.includes(requestedCountry)
      ? requestedCountry
      : allowedCountries[0]
    rewritten.searchParams.set("country", effectiveCountry)
    return NextResponse.rewrite(rewritten)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ["/((?!_next|favicon|public|.*\\..*).*)"],
}
