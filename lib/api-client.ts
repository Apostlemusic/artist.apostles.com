import axios, { type AxiosError, type AxiosRequestConfig } from "axios"
import { AUTH_KEYS, clearSession, getAccessToken, getRefreshToken } from "@/lib/auth"

// Use same-origin by default so the frontend hits Next.js API routes
const baseURL = process.env.NEXT_PUBLIC_API_URL || ""

/**
 * The API is hosted on a platform that cold-starts idle instances; a first
 * request can take 30s+. Without a timeout axios waits forever and the UI hangs
 * on "Logging in...". 60s is long enough to absorb a cold start and short
 * enough to fail visibly.
 */
export const REQUEST_TIMEOUT_MS = 60_000

/** A request is "slow" (likely a cold start) once it passes this mark. */
export const COLD_START_HINT_MS = 4_000

const apiClient = axios.create({
  baseURL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
})

const isBrowser = () => typeof window !== "undefined"

apiClient.interceptors.request.use(
  (config) => {
    if (isBrowser()) {
      const token = getAccessToken()
      if (token) {
        config.headers = config.headers || {}
        ;(config.headers as any).Authorization = `Bearer ${token}`
      }
    }
    return config
  },
  (error) => Promise.reject(error),
)

// ---------------------------------------------------------------------------
// Refresh-on-401
// ---------------------------------------------------------------------------

type Retriable = AxiosRequestConfig & { _retried?: boolean; _skipAuthRefresh?: boolean }

let refreshInFlight: Promise<string | null> | null = null

async function requestNewAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken()
  try {
    // Send the refresh token in the body as well as relying on the cookie:
    // third-party cookies are blocked in Safari and increasingly in Chrome, so
    // the cookie alone is not a dependable channel for a cross-site SPA.
    const res = await axios.post(
      `${baseURL}/api/artist/refreshToken`,
      refreshToken ? { refreshToken } : {},
      { withCredentials: true, timeout: REQUEST_TIMEOUT_MS, headers: { "Content-Type": "application/json" } },
    )
    const next = res?.data?.accessToken
    if (!next) return null
    window.localStorage.setItem(AUTH_KEYS.accessToken, String(next))
    if (res?.data?.refreshToken) {
      window.localStorage.setItem(AUTH_KEYS.refreshToken, String(res.data.refreshToken))
    }
    return String(next)
  } catch {
    return null
  }
}

/** Coalesce concurrent refreshes so a burst of 401s triggers one refresh call. */
function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = requestNewAccessToken().finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

function redirectToLogin() {
  if (!isBrowser()) return
  const path = window.location.pathname + window.location.search
  if (path.startsWith("/auth/")) return
  clearSession()
  window.location.replace(`/auth/login?next=${encodeURIComponent(path)}&reason=expired`)
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = (error.config || {}) as Retriable
    const status = error.response?.status

    if (!isBrowser() || status !== 401 || config._retried || config._skipAuthRefresh) {
      return Promise.reject(error)
    }

    config._retried = true
    const token = await refreshAccessToken()

    if (!token) {
      // Nothing left to authenticate with: drop the stale session instead of
      // leaving the guards believing the user is still signed in.
      redirectToLogin()
      return Promise.reject(error)
    }

    config.headers = { ...(config.headers as any), Authorization: `Bearer ${token}` }
    return apiClient.request(config)
  },
)

/** Extract a human-readable message from an axios error. */
export function apiErrorMessage(error: unknown, fallback = "Something went wrong"): string {
  const err = error as AxiosError<any>
  if (err?.code === "ECONNABORTED" || err?.code === "ETIMEDOUT") {
    return "The server took too long to respond. It may be waking up — please try again."
  }
  if (err?.response) {
    const data = err.response.data
    return (typeof data === "string" ? data : data?.message || data?.data || data?.error) || fallback
  }
  if (err?.request) {
    return "Could not reach the server. Check your connection and try again."
  }
  return (err as any)?.message || fallback
}

/** Server-supplied error code, e.g. ACCOUNT_NOT_VERIFIED. */
export function apiErrorCode(error: unknown): string | undefined {
  const err = error as AxiosError<any>
  return err?.response?.data?.code
}

export function apiErrorStatus(error: unknown): number | undefined {
  return (error as AxiosError)?.response?.status
}

export default apiClient
