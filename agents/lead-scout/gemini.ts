// The only file that talks to Gemini (ADR-0002). It pins the model, spaces the calls and enforces the caps (S6, S12).
import { fetchWithTimeout } from '../../lib/reliability.ts'

export const MODEL = 'gemini-3.5-flash-lite'
export const CALLS_PER_RUN = 40
const SPACING_MS = 4_500
const MAX_ERRORS = 5
const RETRIES = 3

export type Part = { text?: string; functionCall?: { name: string; args?: unknown; id?: string }; functionResponse?: unknown }
export type Content = { role: string; parts: Part[] }
export type Answer = { content: Content; tokens: { input: number; output: number } }
export type Generate = (body: object) => Promise<Answer>

export class CallCapError extends Error {}

type Options = { maxCalls?: number; onCall?: () => void; sleep?: (ms: number) => Promise<void> }

// Every request counts toward the cap, including retries, because Google counts them too.
export function createGemini(key: string, { maxCalls = CALLS_PER_RUN, onCall = () => {}, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }: Options = {}) {
  let calls = 0
  let errorsInARow = 0
  let lastCall = 0
  const generate: Generate = async (body) => {
    for (let attempt = 0; ; attempt++) {
      if (errorsInARow >= MAX_ERRORS) throw new CallCapError('stopped after 5 API errors in a row')
      if (calls >= maxCalls) throw new CallCapError('reached the Gemini call cap for this run')
      const wait = lastCall + SPACING_MS - Date.now()
      if (wait > 0) await sleep(wait)
      lastCall = Date.now()
      calls++
      onCall()
      let problem: string
      let retry = true
      try {
        const res = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(body),
        })
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: { content?: Content }[]
            usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }
          }
          errorsInARow = 0
          const u = json.usageMetadata
          return {
            content: json.candidates?.[0]?.content ?? { role: 'model', parts: [] },
            tokens: { input: u?.promptTokenCount ?? 0, output: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0) },
          }
        }
        problem = `Gemini returned ${res.status}` // never the body: it can repeat the prompt
        retry = res.status === 429 || res.status >= 500
      } catch (err) {
        problem = `Gemini request failed (${(err as Error).name})`
      }
      errorsInARow++
      if (!retry || attempt >= RETRIES) throw new Error(problem)
      await sleep(5_000 * 2 ** attempt)
    }
  }
  return { generate, callsLeft: () => maxCalls - calls }
}
