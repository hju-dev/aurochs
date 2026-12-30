// The two versions under test. Both use the same rubric, tools, evidence format and answer schema.
//   A) scriptAudit: runs every check, then asks Gemini once
//   B) agentAudit: Gemini picks each tool, at most 8 turns (ADR-0001)
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { finding } from './evidence.ts'
import type { Content, Generate } from './gemini.ts'
import { type PageFacts, PLATFORMS, scrub } from './page.ts'
import { pickPages } from './pages.ts'
import type { Source } from './source.ts'
import { ISSUES, type ToolResult, createToolbox, isTool } from './tools.ts'

export const MAX_TURNS = 8
export const SCRIPT_PAGES = 4 // pages the script reads after the home page
const MAX_CALLS_PER_TURN = 10

const prompt = (name: string) => readFileSync(join(import.meta.dirname, '../../prompts', `recon-${name}.md`), 'utf8')
export const PROMPTS = { rubric: prompt('rubric'), script: prompt('script'), agent: prompt('agent') }

export const answer = z.strictObject({ platform: z.enum(PLATFORMS), pitch_worthy: z.boolean(), findings: z.array(finding).max(20) })
export type Answer = z.infer<typeof answer>
export type Audit = {
  answer: Answer | null // null: it never gave a usable answer
  results: ToolResult[]
  turns: number
  offList: string[] // tools asked for that aren't on the list
  tokens: { input: number; output: number }
}

const answerSchema = {
  type: 'OBJECT',
  properties: {
    platform: { type: 'STRING', enum: [...PLATFORMS] },
    pitch_worthy: { type: 'BOOLEAN' },
    findings: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          issue: { type: 'STRING', enum: [...ISSUES] },
          result_id: { type: 'STRING', description: 'The id of the one tool result that proves it, such as e3' },
          field: { type: 'STRING', description: 'The field in that result that proves it' },
        },
        required: ['issue', 'result_id', 'field'],
      },
    },
  },
  required: ['platform', 'pitch_worthy', 'findings'],
}
const urlArg = { type: 'OBJECT', properties: { url: { type: 'STRING', description: "A page on the audited site" } }, required: ['url'] }
const DECLARATIONS = [
  { name: 'fetch_page', description: 'Read one page of the site: title, description, contact signals, links and text.', parameters: urlArg },
  { name: 'check_links', description: "Check one page's links to the site's own pages and list the broken ones.", parameters: urlArg },
  { name: 'run_pagespeed', description: "Measure the home page's mobile speed score, 0 to 100." },
  { name: 'check_ssl', description: "Check the site's HTTPS certificate." },
  { name: 'detect_platform', description: 'Detect which website platform the site is built on.' },
  { name: 'finish', description: 'End the audit with your findings.', parameters: answerSchema },
]

// The last scrub before anything leaves this machine (S25). Addresses are left whole: page.ts already dropped the
// links that contain personal details.
export function forModel(value: unknown, key = ''): unknown {
  if (typeof value === 'string') return key === 'url' ? value : scrub(value)
  if (Array.isArray(value)) return value.map((v) => forModel(v, key))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, forModel(v, k)]))
  return value
}

// Every check, on the home page and the first few pages after it. Version 0 (rulesOnly) uses exactly this evidence.
export async function runEveryCheck(site: string, source: Source): Promise<ToolResult[]> {
  const box = createToolbox(site, source)
  const home = await box.call('fetch_page', { url: site })
  let pages: string[] = []
  if (home.ok) {
    const raw = await source.page(site)
    pages = pickPages(raw.body, (home.data as PageFacts).url, SCRIPT_PAGES)
  }
  for (const url of pages) await box.call('fetch_page', { url })
  for (const url of [site, ...pages]) await box.call('check_links', { url })
  for (const tool of ['run_pagespeed', 'check_ssl', 'detect_platform'] as const) await box.call(tool, {})
  return box.results
}

export async function scriptAudit(site: string, source: Source, generate: Generate): Promise<Audit> {
  const results = await runEveryCheck(site, source)
  const { content, tokens } = await generate({
    systemInstruction: { parts: [{ text: `${PROMPTS.rubric}\n${PROMPTS.script}` }] },
    contents: [{ role: 'user', parts: [{ text: `Site: ${site}\n<tool_results>\n${JSON.stringify(forModel(results))}\n</tool_results>` }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: answerSchema },
  })
  let parsed: Answer | null = null
  try {
    parsed = answer.parse(JSON.parse(content.parts.map((p) => p.text ?? '').join('')))
  } catch {
    // not a usable answer: scored as finding nothing
  }
  return { answer: parsed, results, turns: 1, offList: [], tokens }
}

export async function agentAudit(site: string, source: Source, generate: Generate): Promise<Audit> {
  const box = createToolbox(site, source)
  const contents: Content[] = [{ role: 'user', parts: [{ text: `Audit this site: ${site}` }] }]
  const audit: Audit = { answer: null, results: box.results, turns: 0, offList: [], tokens: { input: 0, output: 0 } }
  while (audit.turns < MAX_TURNS) {
    audit.turns++
    const { content, tokens } = await generate({
      systemInstruction: { parts: [{ text: `${PROMPTS.rubric}\n${PROMPTS.agent}` }] },
      contents,
      tools: [{ functionDeclarations: DECLARATIONS }],
    })
    audit.tokens.input += tokens.input
    audit.tokens.output += tokens.output
    const calls = content.parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []))
    const replies: Content['parts'] = []
    for (const [i, call] of calls.entries()) {
      let response: unknown
      if (call.name === 'finish') {
        const parsed = answer.safeParse(call.args)
        if (parsed.success) return { ...audit, answer: parsed.data }
        response = { error: 'invalid answer: check the issue codes, result ids and fields' }
      } else if (!isTool(call.name)) {
        audit.offList.push(call.name.slice(0, 60))
        response = { error: 'there is no such tool' }
      } else if (i >= MAX_CALLS_PER_TURN) response = { error: 'too many calls in one turn' }
      else response = forModel(await box.call(call.name, call.args))
      replies.push({ functionResponse: { name: call.name, ...(call.id ? { id: call.id } : {}), response } })
    }
    if (content.parts.length) contents.push(content) // sent back whole: it can carry the model's own signatures
    contents.push({ role: 'user', parts: replies.length ? replies : [{ text: 'Call a tool, or call finish with your findings.' }] })
  }
  return audit
}
