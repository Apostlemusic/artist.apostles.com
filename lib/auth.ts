export type AuthPayload = {
  exp: number
  email?: string
  artistId?: string
  name?: string
}

export const AUTH_KEYS = {
  auth: "apostles_auth",
  email: "apostles_email",
  artistId: "apostles_artist_id",
  artistName: "apostles_artist_name",
  accessToken: "apostles_access_token",
  refreshToken: "apostles_refresh_token",
} as const

/** Decode a JWT payload without verifying it (verification is the server's job). */
export function decodeJwt(token: string): Record<string, any> | null {
  try {
    const part = token.split(".")[1]
    if (!part) return null
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/")
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4)
    return JSON.parse(decodeURIComponent(escape(window.atob(padded))))
  } catch {
    return null
  }
}

/**
 * Session expiry is derived from the access token itself. The previous version
 * hardcoded a 6-day window while the token was only valid for an hour, so the
 * route guards kept rendering the dashboard long after every API call had
 * started returning 401.
 */
export function sessionExpiryFromTokens(accessToken?: string, refreshToken?: string): number {
  const refreshExp = refreshToken ? decodeJwt(refreshToken)?.exp : undefined
  const accessExp = accessToken ? decodeJwt(accessToken)?.exp : undefined
  const exp = refreshExp ?? accessExp
  if (typeof exp === "number" && Number.isFinite(exp)) return exp * 1000
  // No parsable token: fall back to a short window rather than a long stale one.
  return Date.now() + 60 * 60 * 1000
}

export function getAccessToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_KEYS.accessToken)
  } catch {
    return null
  }
}

export function getRefreshToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_KEYS.refreshToken)
  } catch {
    return null
  }
}

/** True when the access token is expired (or within `skewMs` of expiring). */
export function isAccessTokenExpired(skewMs = 30_000): boolean {
  const token = getAccessToken()
  if (!token) return true
  const exp = decodeJwt(token)?.exp
  if (typeof exp !== "number") return true
  return Date.now() + skewMs >= exp * 1000
}

/** Persist a session from any auth response (login, verifyOtp, refresh). */
export function saveSession(res: any, fallbackEmail?: string) {
  try {
    const accessToken = res?.accessToken ? String(res.accessToken) : undefined
    const refreshToken = res?.refreshToken ? String(res.refreshToken) : undefined
    if (accessToken) window.localStorage.setItem(AUTH_KEYS.accessToken, accessToken)
    if (refreshToken) window.localStorage.setItem(AUTH_KEYS.refreshToken, refreshToken)

    const email = res?.artistEmail || res?.artist?.email || fallbackEmail
    if (email) window.localStorage.setItem(AUTH_KEYS.email, String(email))

    const artistId = res?.artist?.artistId || res?.artist?.id || res?.artist?._id
    const artistName = res?.artist?.name
    if (artistId) window.localStorage.setItem(AUTH_KEYS.artistId, String(artistId))
    if (artistName) window.localStorage.setItem(AUTH_KEYS.artistName, String(artistName))

    const payload: AuthPayload = { exp: sessionExpiryFromTokens(accessToken, refreshToken), email }
    window.localStorage.setItem(AUTH_KEYS.auth, JSON.stringify(payload))
  } catch {}
}

export function getAuth(): AuthPayload | null {
  try {
    const raw = window.localStorage.getItem(AUTH_KEYS.auth)
    if (!raw) return null
    const parsed: AuthPayload = JSON.parse(raw)
    const id = window.localStorage.getItem(AUTH_KEYS.artistId) || undefined
    const name = window.localStorage.getItem(AUTH_KEYS.artistName) || undefined
    const payload: AuthPayload = { ...parsed, artistId: id, name }
    if (!payload.exp || Date.now() > payload.exp) return null
    return payload
  } catch {
    return null
  }
}

/** Clear session state without navigating. */
export function clearSession() {
  try {
    for (const key of Object.values(AUTH_KEYS)) {
      if (key === AUTH_KEYS.email) continue // keep for OTP prefill
      window.localStorage.removeItem(key)
    }
  } catch {}
}

export function logout(redirectTo: string = "/auth/login") {
  // Ask the server to clear its httpOnly cookies too, otherwise the cookie
  // session outlives the local one and the middleware silently re-authenticates
  // the "logged out" user on the next request.
  const done = () => {
    clearSession()
    try {
      window.localStorage.removeItem(AUTH_KEYS.email)
    } catch {}
    window.location.href = redirectTo
  }

  try {
    const base = process.env.NEXT_PUBLIC_API_URL || ""
    void fetch(`${base}/api/artist/logout`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      keepalive: true,
    })
      .catch(() => {})
      .finally(done)
  } catch {
    done()
  }
}
