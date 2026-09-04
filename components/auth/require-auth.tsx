'use client'

import * as React from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { artistApi } from '@/lib/api/artist'
import { AUTH_KEYS, clearSession, getAuth, getRefreshToken, isAccessTokenExpired } from '@/lib/auth'

type Props = {
  children: React.ReactNode
}

/**
 * Client-side auth guard.
 *
 * The session window is derived from the JWT itself (see lib/auth), so this no
 * longer waves through users whose tokens expired hours ago. If the access
 * token is stale but a refresh token remains, it refreshes once before deciding
 * - otherwise a user returning after an hour would be bounced to login even
 * though their 7-day refresh token is still good.
 */
export function RequireAuth({ children }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const [allowed, setAllowed] = React.useState<boolean | null>(null)

  React.useEffect(() => {
    let cancelled = false

    const check = async () => {
      const auth = getAuth()
      if (!auth) {
        clearSession()
        if (!cancelled) setAllowed(false)
        return
      }

      if (isAccessTokenExpired()) {
        const refresh = getRefreshToken()
        if (!refresh) {
          clearSession()
          if (!cancelled) setAllowed(false)
          return
        }
        try {
          const res = await artistApi.refreshToken(refresh)
          if (res?.accessToken) {
            window.localStorage.setItem(AUTH_KEYS.accessToken, String(res.accessToken))
            if (res.refreshToken) {
              window.localStorage.setItem(AUTH_KEYS.refreshToken, String(res.refreshToken))
            }
          } else {
            clearSession()
            if (!cancelled) setAllowed(false)
            return
          }
        } catch {
          clearSession()
          if (!cancelled) setAllowed(false)
          return
        }
      }

      if (!cancelled) setAllowed(true)
    }

    check()
    return () => {
      cancelled = true
    }
  }, [pathname])

  React.useEffect(() => {
    if (allowed === false) {
      const next = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/dashboard'
      router.replace(`/auth/login?next=${encodeURIComponent(next)}`)
    }
  }, [allowed, router])

  if (allowed === null || allowed === false) {
    // Checking, or already redirecting - render nothing to avoid a flash of
    // protected content.
    return null
  }

  return <>{children}</>
}
