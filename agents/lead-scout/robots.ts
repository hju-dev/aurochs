// Reads a robots.txt file and decides whether one agent may fetch one URL (RFC 9309; S24).
// What to do when the file is missing or can't be reached is decided in fetch.ts.
type Rule = { allow: boolean; path: string }

const MAX_CHARS = 512_000 // RFC 9309 2.5: read at least 500 KiB

// One spelling for every path, so "/%7Ejoe" equals "/~joe" and "/café" equals "/caf%C3%A9" (RFC 9309 2.2.2).
function normalize(path: string): string {
  return path
    .replace(/[^\x00-\x7F]+/g, (s) => encodeURIComponent(s.toWellFormed()))
    .replace(/%[0-9a-f]{2}/gi, (hex) => {
      const char = String.fromCharCode(parseInt(hex.slice(1), 16))
      return /[A-Za-z0-9\-._~]/.test(char) ? char : hex.toUpperCase()
    })
}

function rulesFor(txt: string, agent: string): Rule[] {
  const groups = new Map<string, Rule[]>()
  let current: Rule[][] = []
  let lastWasAgent = false
  for (const raw of txt.slice(0, MAX_CHARS).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const line = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(raw.replace(/#.*/, ''))
    if (!line) continue
    const key = line[1]!.toLowerCase()
    if (key === 'user-agent') {
      if (!lastWasAgent) current = []
      const name = line[2]!.toLowerCase()
      if (!groups.has(name)) groups.set(name, [])
      current.push(groups.get(name)!) // the same name twice shares one list, which merges the groups
      lastWasAgent = true
    } else if (key === 'allow' || key === 'disallow') {
      if (line[2]) for (const rules of current) rules.push({ allow: key === 'allow', path: normalize(line[2]) })
      lastWasAgent = false
    }
    // Any other line, such as Sitemap, neither ends a group nor starts one.
  }
  return groups.get(agent.toLowerCase()) ?? groups.get('*') ?? []
}

// "*" matches anything and a final "$" means the end. Searching piece by piece, not with a regex,
// means a hostile file full of wildcards can't freeze the run.
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$')
  const pieces = (anchored ? pattern.slice(0, -1) : pattern).split('*')
  if (!path.startsWith(pieces[0]!)) return false
  let at = pieces[0]!.length
  for (let i = 1; i < pieces.length; i++) {
    const piece = pieces[i]!
    if (anchored && i === pieces.length - 1) return path.length - piece.length >= at && path.endsWith(piece)
    const found = path.indexOf(piece, at)
    if (found < 0) return false
    at = found + piece.length
  }
  return !anchored || at === path.length
}

export function robotsAllows(txt: string, agent: string, url: string): boolean {
  const { pathname, search } = new URL(url)
  if (pathname === '/robots.txt') return true
  // A real * or $ in the address must not look like a wildcard.
  const path = normalize(pathname + search).replaceAll('*', '%2A').replaceAll('$', '%24')
  let best: Rule | undefined
  for (const rule of rulesFor(txt, agent)) {
    if (!matches(rule.path, path)) continue
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule
  }
  return best?.allow ?? true
}
