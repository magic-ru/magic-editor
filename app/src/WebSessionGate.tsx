import { useEffect, useState, type FormEvent } from "react"
import App from "./App"
import { WorldWorkspace } from "@/components/world/WorldWorkspace"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { getWebSession, loginWebSession, setWebSession, type WebSession } from "@/lib/api-web"

export default function WebSessionGate() {
  const [session, setSession] = useState<WebSession | null>(null)
  const [token, setToken] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const bootstrap = async () => {
    setBusy(true); setError("")
    try {
      const result = await getWebSession()
      if (result.authenticated) { setWebSession(result); setSession(result) }
      else setSession(result)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  useEffect(() => {
    let active = true
    getWebSession().then(result => {
      if (!active) return
      if (result.authenticated) setWebSession(result)
      setSession(result)
    }).catch(e => {
      if (active) setError(e instanceof Error ? e.message : String(e))
    }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [])
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError("")
    try {
      const result = await loginWebSession(token)
      setWebSession(result); setSession(result); setToken("")
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  if (session?.authenticated) return <WorldWorkspace><App /></WorldWorkspace>
  return <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
    <h1 className="text-xl font-semibold">Вход в редактор</h1>
    {error && <Alert variant="destructive"><AlertTitle>Не удалось подключиться</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
    {session && !session.authenticated && <form onSubmit={submit} className="flex flex-col gap-4">
      <FieldGroup><Field><FieldLabel htmlFor="session-token">Токен доступа</FieldLabel><Input id="session-token" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} required /></Field></FieldGroup>
      <Button type="submit" disabled={busy || !token}>{busy ? "Подключение…" : "Войти"}</Button>
    </form>}
    <Button variant="outline" onClick={() => void bootstrap()} disabled={busy}>{busy ? "Проверка…" : "Повторить подключение"}</Button>
  </main>
}
