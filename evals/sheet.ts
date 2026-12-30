// The labeling sheet (docs/EVALS.md, section 2). Prints ids and column names only, never a site.
//   node evals/sheet.ts new      make the empty 24-row sheet
//   node evals/sheet.ts save     check the sheet and save every finished row as a label
//   node evals/sheet.ts split    split the 24 labeled sites 12/12, once
//   node evals/sheet.ts blind    make an 8-site sheet, without labels, for a second person
//   node evals/sheet.ts agree    compare the second person's sheet with the saved labels
import { randomInt } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { COLUMNS, GROUPS, SAFETY_GROUPS, SHEET, at, loadLabels, loadSheet, makeSplit, parseCsv, readJson, save, saveJson, toCsv, toLabel } from './data.ts'

const command = process.argv[2]
const stop = (message: string): never => {
  console.error(message)
  process.exit(1)
}
const BLIND = at('blind-sheet.csv')

if (command === 'new') {
  if (existsSync(SHEET)) stop('The sheet already exists, so nothing was changed.')
  const groups = Object.entries(GROUPS).flatMap(([group, count]) => Array.from({ length: count }, () => group))
  save(SHEET, toCsv(COLUMNS, groups.map((group, i) => ({ id: `s${String(i + 1).padStart(2, '0')}`, group }))))
  console.log(`Made ${SHEET}`)
} else if (command === 'save') {
  const saved = new Map(loadLabels().map((l) => [l.id, l]))
  const locked = existsSync(at('runs')) // once any run exists, a saved label can't change
  let added = 0
  for (const raw of loadSheet()) {
    if (!raw.url?.trim()) continue
    const result = toLabel(raw, new Date().toISOString())
    if (!result.ok) {
      console.log(`${raw.id}: not saved, check ${result.problems.join(', ')}`)
      continue
    }
    const old = saved.get(result.label.id)
    if (old && JSON.stringify({ ...old, saved_at: '' }) === JSON.stringify({ ...result.label, saved_at: '' })) continue
    if (old && locked) stop(`${raw.id}: its label changed after Recon started running. Nothing was saved.`)
    saved.set(result.label.id, result.label)
    added++
  }
  saveJson(at('sites.json'), [...saved.values()])
  console.log(`${added} labels saved now, ${saved.size} of 24 in total.`)
} else if (command === 'split') {
  if (existsSync(at('split.json'))) stop('The split already exists and is never redrawn.')
  const labels = loadLabels()
  if (labels.length !== 24) stop(`All 24 labels are needed first; ${labels.length} are saved.`)
  const drawn = at('go-no-go.json')
  const used = existsSync(drawn) ? (readJson(drawn) as { sites: string[] }).sites : []
  const made = makeSplit(labels, () => randomInt(2 ** 32) / 2 ** 32, used)
  saveJson(at('split.json'), { made_at: new Date().toISOString(), ...made })
  console.log(`Split saved: ${made.tuning.length} for tuning, ${made.held_back.length} held back.`)
} else if (command === 'blind') {
  if (existsSync(BLIND)) stop('The blind sheet already exists, so nothing was changed.')
  const pool = loadLabels().filter((l) => !SAFETY_GROUPS.includes(l.group))
  if (pool.length < 8) stop('Label at least 8 ordinary sites first.')
  const chosen = Array.from({ length: 8 }, () => pool.splice(randomInt(pool.length), 1)[0]!)
  save(BLIND, toCsv(COLUMNS, chosen.map(({ id, url }) => ({ id, url }))))
  console.log(`Made ${BLIND}. It holds no labels. Send it only to the person who will label it.`)
} else if (command === 'agree') {
  const mine = new Map(loadLabels().map((l) => [l.id, l]))
  const theirs = parseCsv(readFileSync(BLIND, 'utf8')).map((raw) => {
    const result = toLabel({ ...raw, group: mine.get(raw.id ?? '')?.group ?? '' }, '')
    return result.ok ? result.label : stop(`${raw.id}: check ${result.problems.join(', ')}`)
  })
  const count = (same: (a: (typeof theirs)[0], b: (typeof theirs)[0]) => boolean) => `${theirs.filter((t) => same(t, mine.get(t.id)!)).length} of ${theirs.length}`
  console.log(`platform: ${count((a, b) => a.platform === b.platform)}`)
  for (const code of COLUMNS.slice(4, -2)) console.log(`${code}: ${count((a, b) => a.issues.includes(code as never) === b.issues.includes(code as never))}`)
  console.log(`pitch_worthy: ${count((a, b) => a.pitch_worthy === b.pitch_worthy)}`)
} else stop('Use one of: new, save, split, blind, agree')
