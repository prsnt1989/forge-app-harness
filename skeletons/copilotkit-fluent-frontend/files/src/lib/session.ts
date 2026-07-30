/**
 * Session id helper. A UUID is minted once per browser session and sent as the
 * `X-Session-Id` header on every API call; the backend binds it into a contextvar
 * (see backend app/main.py SessionMiddleware). For CopilotKit / AG-UI, the
 * threadId == session_id, so resetting the session also resets the chat thread.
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
