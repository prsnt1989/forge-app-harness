/**
 * Session id helper. A UUID is minted once per browser session and sent as the
 * `X-Session-Id` header on every API call; the backend binds it into a contextvar
 * (see backend app/main.py SessionMiddleware). For AG-UI, thread_id == session_id.
 */
const KEY = '{{project_slug}}_session_id'

export function getSessionId(): string {
  let id = sessionStorage.getItem(KEY)
  if (!id) {
    id = crypto.randomUUID()
    sessionStorage.setItem(KEY, id)
  }
  return id
}

export function renewSessionId(): string {
  const id = crypto.randomUUID()
  sessionStorage.setItem(KEY, id)
  return id
}

export function sessionHeaders(): Record<string, string> {
  return { 'X-Session-Id': getSessionId() }
}
