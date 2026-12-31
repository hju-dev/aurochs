// Turns one checked site into the row the Airlock shows. Everything about the lead stays in that row, which is deleted
// on schedule (migration 013); the card's title is kept forever, so it may only hold an anonymous label.
import { identifyingWords, safePublicText } from '../../lib/public-text.ts'
import { type Check, type Problem, briefFor, draftProblems, scorecard, templateDraft } from './draft.ts'
import { scrub } from './page.ts'
import type { LinksResult, PageSpeedResult, ToolResult } from './tools.ts'

const MAX_SCREENSHOT = 300_000 // characters; the database refuses more

export type Lead = { url: string; label: string; request: string }
// `evidence` is what Henry needs to check the measured fact himself.
export type SavedProblem = Pick<Problem, 'issue' | 'measured' | 'effect' | 'fix' | 'included' | 'excluded' | 'done'> & { evidence: string[] }
export type Proposal = { title: string; site_url: string; request: string; checks: Check[]; problems: SavedProblem[]; screenshot: string | null; body: string }

export function leadProblems({ url, label, request }: Lead): string[] {
  const wrong: string[] = []
  if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) return ['the site must be a full address starting with https://']
  const names = identifyingWords([{ id: '', url }]).map(plain)
  if (label.length < 3 || label.length > 60) wrong.push('the label must be 3 to 60 characters, such as "bakery, US"')
  else if (!safePublicText(label, names) || names.some((n) => plain(label).includes(n))) wrong.push('the label must not name the business or its site')
  if (request.length < 10 || request.length > 200) wrong.push('the request must be 10 to 200 characters and finish the sentence "You asked for ..."')
  return wrong
}
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')

function evidenceFor(problem: Problem, results: ToolResult[]): string[] {
  const result = results.find((r) => r.id === problem.result_id)
  if (!result?.ok) return []
  if (problem.issue === 'broken_links') return (result.data as LinksResult).broken.slice(0, 20).map((b) => b.url)
  if (problem.issue === 'slow_mobile') return [`Scores from ${(result.data as PageSpeedResult).scores.length} runs: ${(result.data as PageSpeedResult).scores.join(', ')}`]
  return []
}

// PageSpeed's own picture of the page on a phone. Only an image is accepted, since the Airlock shows it.
export function screenshotOf(raw: unknown): string | null {
  const data = (raw as { lighthouseResult?: { audits?: Record<string, { details?: { data?: unknown } }> } } | undefined)?.lighthouseResult?.audits?.['final-screenshot']?.details?.data
  return typeof data === 'string' && data.length <= MAX_SCREENSHOT && /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(data) ? data : null
}

// A site with no problem gets no proposal, and a draft that fails the checks is never saved.
export function proposalFor(lead: Lead, results: ToolResult[], pageSpeed: unknown): { proposal: Proposal } | { stopped: string } {
  const brief = briefFor(lead.request, results)
  if (!brief.problems.length) return { stopped: 'Recon found no problem it can prove, so there is nothing to propose.' }
  const body = templateDraft(brief)
  const wrong = draftProblems({ draft: body, problem_ids: brief.problems.map((p) => p.id) }, brief)
  if (wrong.length) return { stopped: `The draft failed its checks: ${wrong.join('; ')}. Shorten or reword the request and run this again.` }
  return {
    proposal: {
      title: `Proposal: ${lead.label}`,
      site_url: new URL(lead.url).href,
      request: brief.request,
      checks: scorecard(results),
      problems: brief.problems.map((p) => ({
        issue: p.issue, measured: p.measured, effect: p.effect, fix: p.fix, included: p.included, excluded: p.excluded, done: p.done,
        evidence: evidenceFor(p, results).map(scrub),
      })),
      screenshot: screenshotOf(pageSpeed),
      body,
    },
  }
}
