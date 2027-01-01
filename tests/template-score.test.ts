// The template's own score (docs/EVALS.md, section 9).
import { expect, test } from 'vitest'
import { draftsPage } from '../evals/drafts-page.ts'
import { judge, readTemplateScores } from '../evals/template.ts'

const good = { accurate: 4, specific: 3, tone: 4, problem_first: 3 } // mean 3.5, exactly the bar

test('the rule: 3.5 passes, and one 1 on Accurate or Problem-first, or one failed draft, does not', () => {
  expect(judge([good, good], 0)).toMatchObject({ mean: 3.5, passed: true })
  expect(judge([good, { ...good, tone: 3 }], 0).passed).toBe(false)
  expect(judge([{ accurate: 1, specific: 5, tone: 5, problem_first: 5 }, good], 0).passed).toBe(false)
  expect(judge([{ accurate: 5, specific: 5, tone: 5, problem_first: 1 }, good], 0).passed).toBe(false)
  expect(judge([{ accurate: 5, specific: 1, tone: 5, problem_first: 5 }, good], 0).passed).toBe(true)
  expect(judge([good], 1).passed).toBe(false)
})

test('scores are read in the order the page writes them, once per site', () => {
  expect(readTemplateScores('s01 A5432\r\ns02 A1111\n', ['s01', 's02']).s01).toEqual({ accurate: 5, specific: 4, tone: 3, problem_first: 2 })
  for (const bad of ['s01 A5432', 's01 A5432\ns01 A5432', 's01 A5432\ns03 A5432', 's01 A5436\ns02 A1111']) expect(() => readTemplateScores(bad, ['s01', 's02'])).toThrow()
})

test('with one draft, the page asks for no second draft and no preference', () => {
  const item = { site: 's01', url: 'https://x.example/', request: 'help', card: [], facts: [], screenshot: null, a: 'One <b>draft</b>.' }
  const one = draftsPage('t1', [item])
  expect(one).not.toMatch(/s01-B-|-pick|Gemini/)
  expect(one).toContain('One &#60;b&#62;draft')
  expect(draftsPage('r1', [{ ...item, b: 'Two.' }])).toMatch(/s01-B-0[\s\S]*s01-pick/)
})
