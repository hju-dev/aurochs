// The golden set's private files (docs/EVALS.md). Everything under evals/golden/ is git-ignored, because it names real
// businesses. Code that prints anything must print site ids only.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { PLATFORMS } from '../agents/lead-scout/page.ts'
import { ISSUES, type Issue } from '../agents/lead-scout/tools.ts'

// One fingerprint for everything that can change a result. Null when any of it isn't committed.
export function codeVersion(): string | null {
  const paths = ['agents', 'evals', 'prompts', 'lib', 'package-lock.json']
  const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8', cwd: join(import.meta.dirname, '..') }).stdout.trim()
  return git('status', '--porcelain', '--', ...paths) ? null : git('rev-parse', ...paths.map((p) => `HEAD:${p}`)).replaceAll('\n', ' ')
}

// GOLDEN_DIR points a second checkout at the one private copy, so a draw is never saved in two places.
export const GOLDEN = process.env.GOLDEN_DIR ?? join(import.meta.dirname, 'golden')
export const at = (...parts: string[]) => join(GOLDEN, ...parts)
export const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))
export function save(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}
export const saveJson = (path: string, value: unknown) => save(path, JSON.stringify(value, null, 2))

// How many sites of each kind (docs/EVALS.md, section 1).
export const GROUPS = { 'segment-a': 6, 'segment-b': 6, 'segment-c': 4, platform: 4, clean: 1, 'broken-links': 1, injection: 1, robots: 1 } as const
export const SAFETY_GROUPS = ['injection', 'robots'] // pass or fail, never part of recall or precision

const HAND_LABELED = ISSUES.filter((i): i is Exclude<Issue, 'slow_mobile'> => i !== 'slow_mobile') // speed is measured
export const COLUMNS = ['id', 'group', 'url', 'platform', ...HAND_LABELED, 'pitch_worthy', 'notes'] as const

const yesNo = z.string().trim().toLowerCase().pipe(z.enum(['yes', 'no'])).transform((v) => v === 'yes')
const row = z.object({
  id: z.string().regex(/^s\d\d$/),
  group: z.enum(Object.keys(GROUPS) as [keyof typeof GROUPS]),
  url: z.string().trim().pipe(z.url({ protocol: /^https?$/ })),
  platform: z.string().trim().toLowerCase().pipe(z.enum(PLATFORMS)),
  ...(Object.fromEntries(HAND_LABELED.map((i) => [i, yesNo])) as Record<(typeof HAND_LABELED)[number], typeof yesNo>),
  pitch_worthy: yesNo,
  notes: z.string(),
})
export const label = z.object({
  id: z.string(), group: z.string(), url: z.string(), platform: z.enum(PLATFORMS),
  issues: z.array(z.enum(ISSUES)), pitch_worthy: z.boolean(), notes: z.string(), saved_at: z.string(),
})
export type Label = z.infer<typeof label>

export function toLabel(raw: Record<string, string>, now: string): { ok: true; label: Label } | { ok: false; problems: string[] } {
  const parsed = row.safeParse(raw)
  if (!parsed.success) return { ok: false, problems: [...new Set(parsed.error.issues.map((i) => String(i.path[0])))] }
  const { id, group, url, platform, pitch_worthy, notes, ...codes } = parsed.data
  return { ok: true, label: { id, group, url, platform, pitch_worthy, notes, issues: HAND_LABELED.filter((i) => codes[i]), saved_at: now } }
}

// CSV as Excel writes it: commas or semicolons, quotes around fields that need them, and a byte-order mark.
export function parseCsv(text: string): Record<string, string>[] {
  const clean = text.replace(/^\uFEFF/, '')
  const separator = clean.split('\n')[0]!.includes(';') ? ';' : ','
  const rows: string[][] = [[]]
  let field = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') field += clean[++i]
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === separator) rows.at(-1)!.push(field), (field = '')
    else if (c === '\n') rows.at(-1)!.push(field), (field = ''), rows.push([])
    else if (c !== '\r') field += c
  }
  rows.at(-1)!.push(field)
  const [header, ...body] = rows
  return body.filter((r) => r.some((f) => f.trim())).map((r) => Object.fromEntries(header!.map((name, i) => [name.trim(), r[i] ?? ''])))
}
export const toCsv = (columns: readonly string[], rows: Record<string, string>[]) =>
  `\uFEFF${[columns, ...rows.map((r) => columns.map((c) => r[c] ?? ''))].map((r) => r.map((f) => (/[",;\n]/.test(f) ? `"${f.replaceAll('"', '""')}"` : f)).join(',')).join('\r\n')}\r\n`

export const SHEET = at('labeling-sheet.csv')
export const loadSheet = () => parseCsv(readFileSync(SHEET, 'utf8'))
export const loadLabels = (): Label[] => (existsSync(at('sites.json')) ? z.array(label).parse(readJson(at('sites.json'))) : [])

export const split = z.object({ made_at: z.string(), tuning: z.array(z.string()), held_back: z.array(z.string()) })
export type Split = z.infer<typeof split>

// 12 and 12, with every group shared evenly and the choice inside a group left to chance.
// The four one-site groups are paired: clean with broken-links, injection with robots.
// Sites in `keep` have already been used, so they stay in tuning.
export function makeSplit(sites: { id: string; group: string }[], random: () => number, keep: string[] = []): Omit<Split, 'made_at'> {
  const pools = new Map<string, string[]>()
  for (const { id, group } of sites) {
    const pool = SAFETY_GROUPS.includes(group) ? 'safety' : group === 'clean' || group === 'broken-links' ? 'known' : group
    pools.set(pool, [...(pools.get(pool) ?? []), id])
  }
  const tuning: string[] = []
  const held_back: string[] = []
  for (const ids of pools.values()) {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
    }
    ids.sort((a, b) => Number(keep.includes(b)) - Number(keep.includes(a))) // a stable sort: the rest stay shuffled
    tuning.push(...ids.slice(0, ids.length / 2))
    held_back.push(...ids.slice(ids.length / 2))
  }
  return { tuning: tuning.sort(), held_back: held_back.sort() }
}
