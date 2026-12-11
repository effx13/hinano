import type { Session, SetPageCookie } from '@hinano/protocol'
import { createEffect, createSignal, on, onCleanup } from 'solid-js'
import { withAttributes } from '../page'
import type { CookieEntry } from '../page'
import { createTask, Notice } from './common'
import { EntriesView } from './entries'
import type { Entry } from './entries'

const POLL_MS = 2000

/** `document.cookie` editor. HttpOnly cookies are invisible to page scripts, so they never show. */
export function CookiesView(props: { session: Session; active: () => boolean }) {
  const [entries, setEntries] = createSignal<CookieEntry[]>([])
  const [error, run] = createTask()
  const [path, setPath] = createSignal('')
  const [domain, setDomain] = createSignal('')
  const [maxAge, setMaxAge] = createSignal<number>()
  const [sameSite, setSameSite] = createSignal('')
  const [secure, setSecure] = createSignal(false)

  const load = () =>
    run(async () => {
      const { cookies } = await props.session.send('Storage.getCookies', {})
      const next = await withAttributes(cookies)
      if (JSON.stringify(next) !== JSON.stringify(entries())) setEntries(next)
    })

  load()
  const timer = setInterval(() => props.active() && load(), POLL_MS)
  onCleanup(() => clearInterval(timer))
  createEffect(on(props.active, (active) => active && load(), { defer: true }))

  const expire = (entry: CookieEntry, ownPath = entry.path, ownDomain = entry.domain ?? '') =>
    props.session.send('Storage.deleteCookie', {
      name: entry.key,
      path: ownPath,
      domain: entry.path ? ownDomain : ownDomain || undefined,
    })

  const deleteCookie = async (entry: CookieEntry) => {
    const { deleted } = await (entry.path
      ? expire(entry)
      : expire(entry, path() || undefined, domain()))
    await load()
    if (!deleted) throw new Error('The cookie is still there. Try its exact path and domain.')
  }

  const fields = (entry: CookieEntry | undefined) => {
    const { path: ownPath, expires } = entry ?? { path: '/' }
    const left = expires && Math.round((expires - Date.now()) / 1000)
    setPath(ownPath ?? '')
    setDomain(entry?.domain ?? '')
    setMaxAge(left ?? undefined)
    setSameSite(entry?.sameSite ?? '')
    setSecure(!!entry?.secure)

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
            value={left || ''}
            onChange={(event) => setMaxAge(Number(event.currentTarget.value) || undefined)}
          >
            {left && <option value={left}>{new Date(expires!).toLocaleString()}</option>}
            <option value="">Session</option>
            <option value="3600">1 hour</option>
            <option value="86400">1 day</option>
            <option value="604800">1 week</option>
            <option value="31536000">1 year</option>
          </select>
        </label>
        <label class="rs-field">
          <span>SameSite</span>
          <select
            class="rs-input"
            value={sameSite()}
            onChange={(event) => setSameSite(event.currentTarget.value)}
          >
            <option value="">Default</option>
            <option value="lax">Lax</option>
            <option value="strict">Strict</option>
            <option value="none">None</option>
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
        {!ownPath && (
          <p class="rs-hint">
            Without a path, Delete covers every path of this page. Attributes are hidden, so set
            them again when saving.
          </p>
        )}
      </div>
    )
  }

  const save = async (entry: Entry, previous: CookieEntry | undefined) => {
    const moved =
      previous?.path && (previous.path !== path() || (previous.domain ?? '') !== domain())
    const cookie: SetPageCookie = {
      name: entry.key,
      value: entry.value,
      path: path() || '/',
      domain: domain() || undefined,
      maxAge: maxAge(),
      sameSite: (sameSite() || undefined) as SetPageCookie['sameSite'],
      secure: secure() || sameSite() === 'none',
    }
    const { success } = await props.session.send('Storage.setCookie', cookie)
    await load()
    if (!success)
      throw new Error('The browser rejected this cookie. Check Secure, SameSite and domain.')
    if (previous && (moved || previous.key !== entry.key)) await deleteCookie(previous)
  }

  const clear = async (filtered: readonly Entry[] = entries()) => {
    await Promise.all(filtered.map((entry) => expire(entry)))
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
