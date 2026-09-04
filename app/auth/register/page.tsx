"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useForm } from "react-hook-form"
import { artistApi } from "@/lib/api/artist"
import type { RegisterData } from "@/lib/types"
import { apiErrorMessage, COLD_START_HINT_MS } from "@/lib/api-client"
import { AUTH_KEYS } from "@/lib/auth"
import { useToast } from "@/hooks/use-toast"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Button } from "@/components/ui/button"
import { useRouter } from "next/navigation"

export default function RegisterPage() {
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [slow, setSlow] = useState(false)
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (slowTimer.current) clearTimeout(slowTimer.current)
  }, [])
  const { register, handleSubmit } = useForm<RegisterData>({
    defaultValues: { type: "artist" },
  })
  const router = useRouter()

  const onSubmit = async (data: RegisterData) => {
    setLoading(true)
    setSlow(false)
    slowTimer.current = setTimeout(() => setSlow(true), COLD_START_HINT_MS)
    try {
      await artistApi.register(data)
      // Save email to localStorage for verify-otp prefill
      try {
        window.localStorage.setItem(AUTH_KEYS.email, data.email)
      } catch {}
      // Registration does NOT sign the user in - the account is unverified until
      // the OTP is confirmed, so no session is stored here.
      toast({ title: "Registered", description: `Welcome ${data.name}! Check your email for a verification code.` })
      router.push("/auth/verify-otp")
    } catch (e) {
      toast({ title: "Registration failed", description: apiErrorMessage(e, "Registration failed"), variant: "destructive" })
    } finally {
      if (slowTimer.current) clearTimeout(slowTimer.current)
      setSlow(false)
      setLoading(false)
    }
  }

  return (
    <Card className="w-full h-full md:w-1/2 lg:w-1/3 border-0 shadow-none rounded-none bg-transparent">
      <CardHeader>
        <CardTitle className="text-xl">Create your artist account</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" placeholder="Your name" {...register("name", { required: true })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" placeholder="artist@example.com" {...register("email", { required: true })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <PasswordInput id="password" placeholder="••••••••" {...register("password", { required: true })} />
          </div>
          <div className="space-y-2 hidden">
            <Label htmlFor="type">Account Type</Label>
            <Input id="type" readOnly {...register("type")} />
          </div>
          <Button type="submit" className="w-full bg-primary mt-4" disabled={loading}>
            {loading ? "Creating..." : "Register"}
          </Button>
          {slow && (
            <p className="text-xs text-muted-foreground text-center">
              Waking up the server — this can take up to a minute on the first request.
            </p>
          )}
        </form>
        <p className="text-xs text-muted-foreground mt-4 text-center">
          Already have an account? <Link className="text-primary" href="/auth/login">Log in</Link>
        </p>
      </CardContent>
    </Card>
  )
}
