import { disguise } from '@hinano/agent'
import type { Plan, Reply, RequestDetails } from './decide'
import { bodySize } from './decide'
import { absoluteUrl, isBodyless } from './engine'
import type { Engine, Win } from './engine'
import type { Pacer } from './pace'
import { wait } from './pace'

interface FetchDetails extends RequestDetails {
  signal?: AbortSignal | null
}

const ignore = () => undefined

type Identity = Pick<Response, 'url' | 'type' | 'redirected'>

const READERS = ['text', 'json', 'arrayBuffer', 'blob', 'formData', 'bytes'] as const

/**
 * Makes `response` report the URL of the original. `failure` returns why its body failed, which
 * browsers replace with a plain TypeError for bodies made from a stream.
 */
function withIdentity(
  response: Response,
  identity: Identity,
  failure?: () => { reason: unknown } | undefined,
): Response {
  const { clone } = response
  const define = (key: string, value: unknown) =>
    Object.defineProperty(response, key, { configurable: true, writable: true, value })
  define('url', identity.url)
  define('type', identity.type)
  define('redirected', identity.redirected)
  define('clone', function (this: Response) {
    return withIdentity(clone.call(this), identity, failure)
  })
  if (failure) {
    for (const key of READERS) {
      const read = (response as Partial<Response>)[key] as (() => Promise<unknown>) | undefined
      if (!read) continue
      define(key, function (this: Response) {
        return read.call(this).catch((error: unknown) => {
          const cause = failure()
          throw cause ? cause.reason : error
        })
      })
    }
  }
  return response
}

type Controller = ReadableStreamDefaultController<unknown> | ReadableByteStreamController

/** Copies a response with a body that arrives at the pacer's speed. */
export function throttleResponse(
  target: Win,
  response: Response,
  pacer: Pacer,
  signal?: AbortSignal | null,
): Response {
  if (!pacer.limited() || !response.body || response.bodyUsed || response.status < 200) {
    return response
  }

  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let failed: { reason: unknown } | undefined
  let rest: Uint8Array = new Uint8Array(0)

  const source = {
    async pull(controller: Controller) {
      try {
        while (!rest.length) {
          const { done, value } = await reader!.read()
          if (done) {
            controller.close()
            ;(controller as ReadableByteStreamController).byobRequest?.respond(0)
            return
          }
          rest = value
        }
        const size = pacer.piece()
        const piece = rest.length > size ? rest.slice(0, size) : rest
        rest = rest.subarray(piece.length)
        await pacer.take(piece.length, signal)
        ;(controller as ReadableStreamDefaultController<unknown>).enqueue(piece)
      } catch (error) {
        failed = { reason: error }
        reader!.cancel(error).catch(ignore)
        throw error
      }
    },
    cancel: (reason: unknown) => reader!.cancel(reason),
  }

  const stream = () => {
    try {
      return new target.ReadableStream({ ...source, type: 'bytes' })
    } catch {
      return new target.ReadableStream(source, { highWaterMark: 0 })
    }
  }

  try {
    const { status, statusText, headers } = response
    const copy = new target.Response(stream(), { status, statusText, headers })
    reader = response.body.getReader()
    return withIdentity(copy, response, () => failed)
  } catch {
    return response
  }
}

function mockResponse(target: Win, details: FetchDetails, reply: Reply): Response {
  const { status, contentType, body } = reply
  const empty = isBodyless(details.method, status)
  const response = new target.Response(empty ? null : new TextEncoder().encode(body), { status })
  try {
    if (contentType) response.headers.set('content-type', contentType)
  } catch {} // Not a valid header value.
  const sameOrigin = new URL(details.url).origin === target.location.origin
  return withIdentity(response, {
    url: details.url,
    type: sameOrigin ? 'basic' : 'cors',
    redirected: false,
  })
}

function describe(target: Win, args: unknown[]): FetchDetails | undefined {
  if (!args.length) return undefined
  const [input, init] = args as [Request | string | URL, RequestInit | undefined]
  const request =
    typeof target.Request === 'function' && input instanceof target.Request ? input : undefined
  return {
    url: absoluteUrl(target, request ? request.url : String(input)),
    method: String(init?.method ?? request?.method ?? 'GET').toUpperCase(),
    size: bodySize(init?.body),
    signal: init?.signal === undefined ? request?.signal : init.signal,
  }
}

/**
 * Applies the conditions to `fetch`.
 *
 * @returns A function that removes the wrapper. If something else has wrapped `fetch` since,
 * ours stays underneath and passes every call through.
 */
export function patchFetch(target: Win, engine: Engine): () => void {
  const lower = target.fetch
  if (typeof lower !== 'function') return ignore
  let live = true

  const simulate = async (details: FetchDetails, plan: Plan): Promise<Response> => {
    const entry = engine.log.begin('Fetch', details, plan)
    try {
      await wait(plan.hold, details.signal)
    } catch (error) {
      entry.fail('net::ERR_ABORTED', true)
      throw error
    }
    if (!plan.reply) {
      entry.fail(plan.error!)
      throw new target.TypeError('Failed to fetch')
    }
    const response = mockResponse(target, details, plan.reply)
    entry.reply(plan.reply)
    return throttleResponse(target, response, engine.pacer(plan), details.signal)
  }

  const hold = async (
    response: Response,
    plan: Plan,
    until: number,
    signal?: AbortSignal | null,
  ) => {
    try {
      await wait(until - Date.now(), signal)
    } catch (error) {
      response.body?.cancel(error).catch(ignore)
      throw error
    }
    return throttleResponse(target, response, engine.pacer(plan), signal)
  }

  const wrapped = function (this: unknown, ...args: Parameters<typeof fetch>) {
    const pass = () => lower.apply((this ?? target) as Win, args)
    if (!live || !engine.active()) return pass()
    let details: FetchDetails | undefined
    try {
      details = describe(target, args)
    } catch {}
    const plan = details && engine.plan(details)
    if (!details || !plan) return pass()
    if (plan.error || plan.reply) return simulate(details, plan)

    const until = Date.now() + plan.hold
    const { signal } = details
    return pass().then((response) => hold(response, plan, until, signal))
  }

  target.fetch = disguise(wrapped, lower) as typeof fetch
  return () => {
    live = false
    if (target.fetch === wrapped) target.fetch = lower
  }
}
