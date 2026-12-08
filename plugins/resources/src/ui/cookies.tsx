import type { Session, SetPageCookie } from '@hinano/protocol'
import { createEffect, createSignal, For, on, onCleanup } from 'solid-js'
import { errorMessage, Notice } from './common'
import { EntriesView } from './entries'
import type { Entry } from './entries'

const LIFETIMES = [
  { label: 'Session', seconds: undefined },
  { label: '1 hour', seconds: 3600 },
  { label: '1 day', seconds: 86_400 },
  { label: '1 week', seconds: 604_800 },
  { label: '1 year', seconds: 31_536_000 },
] as const

const SAME_SITE = ['', 'Lax', 'Strict', 'None'] as const

const POLL_MS = 2000

/** `document.cookie` editor. HttpOnly cookies are invisible to page scripts, so they never show. */
export function CookiesView(props: { session: Session; active: () => boolean }) {
  const [entries, setEntries] = createSignal<Entry[]>([])
  const [error, setError] = createSignal('')
  const [path, setPath] = createSignal('')
  const [domain, setDomain] = createSignal('')
  const [lifetime, setLifetime] = createSignal(0)
  const [sameSite, setSameSite] = createSignal('')
  const [secure, setSecure] = createSignal(false)

  const load = async () => {
    try {
      const { cookies } = await props.session.send('Storage.getCookies', {})
      const next = cookies.map((cookie) => ({ key: cookie.name, value: cookie.value }))
      const same =
        next.length === entries().length &&
        next.every(
          (entry, index) =>
            entry.key === entries()[index]?.key && entry.value === entries()[index]?.value,
        )
      if (!same) setEntries(next)
      setError('')
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  load()
  const timer = setInterval(() => props.active() && load(), POLL_MS)
  onCleanup(() => clearInterval(timer))
  createEffect(on(props.active, (active) => active && load(), { defer: true }))

  const deleteCookie = async (name: string) => {
    const { deleted } = await props.session.send('Storage.deleteCookie', {
      name,
      path: path() || undefined,
      domain: domain() || undefined,
    })
    await load()
    if (!deleted) throw new Error('The cookie is still there. Try its exact path and domain.')
  }

  const fields = (entry: Entry | undefined) => {
    setPath(entry ? '' : '/')
    setDomain('')

    return (
      <div class="rs-cookie-fields">
        <label class="rs-field">
          <span>Path</span>
          <input
            class="rs-input"
            value={path()}
            placeholder={entry ? 'Any path' : '/'}
            autocapitalize="off"
            spellcheck={false}
            onInput={(event) => setPath(event.currentTarget.value)}
          />
        </label>
        <label class="rs-field">
          <span>Domain</span>
          <input
            class="rs-input"
            value={domain()}
            placeholder="Current host"
            autocapitalize="off"
            spellcheck={false}
            onInput={(event) => setDomain(event.currentTarget.value)}
          />
        </label>
        <label class="rs-field">
          <span>Expires</span>
          <select
            class="rs-input"
            onChange={(event) => setLifetime(Number(event.currentTarget.value))}
          >
            <For each={LIFETIMES}>
              {(item, index) => (
                <option value={index()} selected={index() === lifetime()}>
                  {item.label}
                </option>
              )}
            </For>
          </select>
        </label>
        <label class="rs-field">
          <span>SameSite</span>
          <select class="rs-input" onChange={(event) => setSameSite(event.currentTarget.value)}>
            <For each={SAME_SITE}>
              {(item) => (
                <option value={item} selected={item === sameSite()}>
                  {item || 'Default'}
                </option>
              )}
            </For>
          </select>
        </label>
        <label class="rs-check">
          <input
            type="checkbox"
            checked={secure()}
            onChange={(event) => setSecure(event.currentTarget.checked)}
          />
          Secure
        </label>
        <p class="rs-hint">
          Leave the path empty to delete the cookie on every path of this page. The browser keeps
          the original attributes hidden, so set them again when saving.
        </p>
      </div>
    )
  }

  const save = async (entry: Entry, previousKey: string | undefined) => {
    if (previousKey !== undefined && previousKey !== entry.key) await deleteCookie(previousKey)
    const cookie: SetPageCookie = {
      name: entry.key,
      value: entry.value,
      path: path() || '/',
      domain: domain() || undefined,
      maxAge: LIFETIMES[lifetime()]?.seconds,
      sameSite: (sameSite() || undefined) as SetPageCookie['sameSite'],
      secure: secure(),
    }
    const { success } = await props.session.send('Storage.setCookie', cookie)
    await load()
    if (!success)
      throw new Error('The browser rejected this cookie. Check Secure, SameSite and domain.')
  }

  const clear = async () => {
    await Promise.all(
      entries().map((entry) => props.session.send('Storage.deleteCookie', { name: entry.key })),
    )
    await load()
  }

  return (
    <EntriesView
      entries={entries()}
      noun="cookie"
      keyLabel="Name"
      note={
        <>
          <Notice text={error()} />
          <Notice
            kind="info"
            text="HttpOnly cookies are hidden from page scripts and are not listed."
          />
        </>
      }
      fields={fields}
      onRefresh={load}
      onSave={save}
      onDelete={deleteCookie}
      onClear={clear}
    />
  )
}
