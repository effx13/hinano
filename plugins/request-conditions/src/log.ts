import { captureStack, defineDomain } from '@hinano/agent'
import type { DomainContext } from '@hinano/agent'
import type { Plan, Reply, RequestDetails } from './decide'

/** Reports one request that never reached the network. */
export interface LogEntry {
  reply(reply: Reply): void
  fail(error: string, canceled?: boolean): void
}

export interface RequestLog {
  begin(type: 'Fetch' | 'XHR', request: RequestDetails, plan: Plan): LogEntry
}

let emit: DomainContext['emit'] | undefined
let nextId = 0

/**
 * Delivers blocked and mocked requests, which the network recorder never sees, to the Network
 * panel.
 */
export const requestLogDomain = defineDomain(
  (context) => ({
    names: [],
    handlers: {},
    install() {
      emit = context.emit
      return () => {
        if (emit === context.emit) emit = undefined
      }
    },
  }),
  'request-conditions',
)

const now = () => performance.timeOrigin + performance.now()

export function createRequestLog(): RequestLog {
  return {
    begin(type, { url, method }, plan) {
      const requestId = `conditions-${++nextId}`
      const stack = captureStack(3)
      const timestamp = now()
      emit?.('Network.requestWillBeSent', {
        requestId,
        request: { url, method, headers: {} },
        timestamp,
        wallTime: timestamp,
        type,
        initiator: stack
          ? { type: 'script', url: stack.callFrames[0]?.url, stack }
          : { type: 'other' },
      })
      return {
        reply({ status, contentType, body }) {
          const headers: Record<string, string> = {
            'x-hinano': `Answered by the rule "${plan.rule?.pattern ?? ''}"`,
          }
          if (contentType) headers['content-type'] = contentType
          const mimeType = contentType.split(';')[0]!.trim().toLowerCase()
          emit?.('Network.responseReceived', {
            requestId,
            timestamp: now(),
            type,
            response: { url, status, statusText: '', headers, mimeType },
          })
          emit?.('Network.loadingFinished', {
            requestId,
            timestamp: now(),
            encodedDataLength: 0,
            decodedBodySize: new Blob([body]).size,
          })
        },
        fail(errorText, canceled) {
          emit?.('Network.loadingFailed', {
            requestId,
            timestamp: now(),
            type,
            errorText,
            canceled: canceled || undefined,
          })
        },
      }
    },
  }
}
