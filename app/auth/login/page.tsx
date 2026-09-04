"use client"
import { Suspense, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useForm } from "react-hook-form"
import { useRouter, useSearchParams } from "next/navigation"
import { artistApi } from "@/lib/api/artist"
import { apiErrorCode, apiErrorMessage, COLD_START_HINT_MS } from "@/lib/api-client"
import { AUTH_KEYS, saveSession } from "@/lib/auth"
import type { LoginData } from "@/lib/types"
import { useToast } from "@/hooks/use-toast"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Button } from "@/components/ui/button"

function LoginForm() {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [slow, setSlow] = useState(false)
  const { register, handleSubmit } = useForm<LoginData>()
  const searchParams = useSearchParams()
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Tell the user why they landed back here after their session expired.
  useEffect(() => {
    if (searchParams?.get("reason") === "expired") {
      toast({ title: "Session expired", description: "Please log in again to continue." })
    }
  }, [searchParams, toast])

  useEffect(() => () => {
    if (slowTimer.current) clearTimeout(slowTimer.current)
  }, [])

  const onSubmit = async (data: LoginData) => {
    setLoading(true)
    setSlow(false)
    // The API cold-starts; say so rather than leaving a silent spinner.
    slowTimer.current = setTimeout(() => setSlow(true), COLD_START_HINT_MS)
    try {
      const res = await artistApi.login(data)
      saveSession(res, data.email)
      toast({ title: "Logged in", description: "Welcome back!" })
      const next = searchParams?.get("next")
      router.replace(next && next.startsWith("/") ? next : "/dashboard")
    } catch (e) {
      // An unverified account is a recoverable state, not a failure: send the
      // user to the OTP screen instead of a dead-end error.
      if (apiErrorCode(e) === "ACCOUNT_NOT_VERIFIED") {
        try {
          window.localStorage.setItem(AUTH_KEYS.email, data.email)
        } catch {}
        toast({
          title: "Account not verified",
          description: "Enter the code we emailed you to finish setting up your account.",
        })
        router.push("/auth/verify-otp")
        return
      }
      toast({ title: "Login failed", description: apiErrorMessage(e, "Login failed"), variant: "destructive" })
    } finally {
      if (slowTimer.current) clearTimeout(slowTimer.current)
      setSlow(false)
      setLoading(false)
    }
  }

  return (
    <Card className="w-full h-full md:w-1/2 lg:w-1/3 border-0 shadow-none rounded-none bg-transparent">
      <CardHeader>
        <CardTitle className="text-xl">Log in to your account</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" placeholder="artist@example.com" {...register("email", { required: true })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <PasswordInput id="password" placeholder="••••••••" {...register("password", { required: true })} />
          </div>
          <Button type="submit" className="w-full bg-primary" disabled={loading}>
            {loading ? "Logging in..." : "Log In"}
          </Button>
          {slow && (
            <p className="text-xs text-muted-foreground text-center">
              Waking up the server — this can take up to a minute on the first request.
            </p>
          )}
        </form>
        <div className="mt-4 text-xs text-muted-foreground flex justify-between">
          <Link className="text-primary" href="/auth/register">Create account</Link>
          <Link className="text-primary" href="/auth/forgot-password">Forgot password?</Link>
        </div>
      </CardContent>
    </Card>
  )
}

export default function LoginPage() {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  )
}
