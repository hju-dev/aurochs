// The page where Henry scores each pair of drafts. One private file with no outside requests; it never says which
// draft is Gemini's. Every value is escaped, because addresses and paths come from strangers' sites.
import { CATALOG } from '../agents/lead-scout/catalog.ts'
import type { Check } from '../agents/lead-scout/draft.ts'

export type PageItem = { site: string; url: string; request: string; card: Check[]; facts: string[]; screenshot: string | null; a: string; b?: string } // without `b`, there is one draft to score

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const CRITERIA = [
  ['Accurate', '1 = says something false, 5 = every claim matches the facts'],
  ['Specific', '1 = could go to any business, 5 = clearly about this site'],
  ['Tone', '1 = pushy or confusing, 5 = plain, polite and short'],
  ['Problem first', '1 = opens with an introduction, 5 = opens with their problem'],
] as const

const radios = (name: string, options: string[], legend: string, hint = '') =>
  `<fieldset><legend>${legend}${hint ? `<small>${hint}</small>` : ''}</legend><div class="opts">${options.map((o) => `<label><input type="radio" name="${name}" value="${o}"><span>${o}</span></label>`).join('')}</div></fieldset>`

const draft = (site: string, letter: 'A' | 'B' | '', text: string) =>
  `<article><div><h3>Draft${letter && ` ${letter}`}</h3><div class="text">${text.split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('')}</div></div><div>${CRITERIA.map(([name, hint], i) => radios(`${site}-${letter || 'A'}-${i}`, ['1', '2', '3', '4', '5'], name, hint)).join('')}</div></article>`

const section = (x: PageItem, i: number, all: PageItem[]) => `<section data-site="${x.site}">
<header><p class="count">Site ${i + 1} of ${all.length}</p><h2>The buyer asked for ${esc(x.request)}</h2></header>
<div class="facts">${x.screenshot ? `<img src="${x.screenshot}" alt="The site's home page on a phone">` : ''}<div><h3>What the checks found</h3><ul>${x.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
<p><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Open the site</a></p>
<details><summary>All six checks</summary><ul>${x.card.map((c) => `<li>${esc(c.check)}: <b>${c.status}</b>${c.reason ? ` (${esc(c.reason)})` : ''}</li>`).join('')}</ul></details></div></div>
${x.b === undefined ? `<div class="one">${draft(x.site, '', x.a)}</div>` : `<div class="pair">${draft(x.site, 'A', x.a)}${draft(x.site, 'B', x.b)}</div>
${radios(`${x.site}-pick`, ['A', 'B', 'tie'], 'Which would you rather send?')}`}
</section>`

const catalog = () => Object.values(CATALOG).map((c) => `<li><h3>${esc(c.check)}</h3><p><b>What it may mean:</b> ${esc(c.effect)}</p><p><b>Fix:</b> ${esc(c.fix)}.</p><p><b>Included:</b> ${esc(c.included.join('; '))}.</p><p><b>Not included:</b> ${esc(c.excluded.join('; '))}.</p><p><b>Done when:</b> ${esc(c.done)}</p></li>`).join('')

const pairs = (items: PageItem[]) => items.some((x) => x.b !== undefined)

export const draftsPage = (round: string, items: PageItem[]) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Score the proposal drafts</title><style>
:root{--ink:#14202e;--soft:#4b5b6d;--line:#cfd8e2;--paper:#f6f9fc;--base:#1e3a5f}
*{box-sizing:border-box}body{margin:0;font:1rem/1.55 system-ui,sans-serif;color:var(--ink);background:var(--paper)}
main{max-width:70rem;margin:auto;padding:1.5rem 1rem 8rem}h1{font-size:1.75rem;line-height:1.2;margin:0 0 .75rem}h2{font-size:1.35rem;line-height:1.3;margin:0}h3{font-size:1.05rem;margin:0 0 .5rem}
.intro{max-width:42rem}section{background:#fff;border:1px solid var(--line);border-radius:.75rem;padding:1.25rem;margin:2rem 0}.count{margin:0 0 .25rem;color:var(--soft)}
.facts{display:flex;gap:1.25rem;margin:1rem 0 1.5rem}.facts img{width:7.5rem;height:auto;align-self:flex-start;border:1px solid var(--line);border-radius:.4rem}.facts>div{min-width:0}ul{padding-left:1.2rem;margin:.25rem 0}a{color:#1b4f91}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:1.5rem}article{min-width:0;border-top:3px solid var(--base);padding-top:.75rem}.text{font-size:1.08rem;margin-bottom:1rem}.text p{margin:0 0 .75rem}
.one article{display:grid;grid-template-columns:1.2fr 1fr;gap:2rem}
fieldset{border:0;padding:0;margin:0 0 .9rem}legend{padding:0;font-weight:600}legend small{display:block;font-weight:400;font-size:.875rem;color:var(--soft)}.opts{display:flex;gap:.4rem;margin-top:.3rem}
.opts label{position:relative;flex:0 1 3.25rem}.opts input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}.opts span{display:block;text-align:center;padding:.6rem .4rem;border:1px solid #8090a2;border-radius:.4rem}
.opts input:checked+span{background:var(--base);border-color:var(--base);color:#fff}.opts input:focus-visible+span{outline:3px solid #e0245e;outline-offset:2px}
#bar{position:fixed;inset:auto 0 0;background:#fff;border-top:1px solid var(--line);padding:.75rem 1rem}#bar>div{max-width:68rem;margin:auto;display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;justify-content:space-between}
button{font:inherit;font-weight:600;padding:.7rem 1.1rem;border:0;border-radius:.4rem;background:#e0245e;color:#fff;cursor:pointer}#out{width:100%;height:7rem;font:.9rem monospace}#offers ol{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(18rem,1fr));gap:1.25rem}#offers p{margin:.2rem 0}
@media(max-width:46rem){.pair{grid-template-columns:1fr;gap:2rem}.one article{grid-template-columns:1fr;gap:0}section{padding:1rem .85rem}.opts label{flex:1}}
</style></head><body><main><div class="intro"><h1>Score the proposal drafts</h1>
<p>${pairs(items) ? 'Each site has two drafts, A and B. One of them was written by a fill-in template and the other by Gemini. The order is random. Score both, then choose the one you would rather send.' : 'Each site has one draft, from the template Recon uses now. Score what you read, not what you remember: 1 means you would reject it, 3 means you would approve it with edits, 5 means you would approve it unchanged.'}</p>
<p>The buyer requests are made up, and nothing here is ever sent. Your answers are saved in this browser as you go.</p></div>
${items.map(section).join('\n')}
<section id="offers"><header><h2>Check the fixes you would offer</h2></header><p>Every draft uses this fixed list. Tell Claude in chat what to change. There is nothing to score here.</p><ol>${catalog()}</ol></section>
</main><div id="bar"><div><span id="left" role="status"></span><button type="button" id="copy">Copy my scores</button><textarea id="out" aria-label="Your scores" readonly hidden></textarea></div></div>
<script>
const KEY='recon-drafts-${round}',sites=[...document.querySelectorAll('[data-site]')].map(s=>s.dataset.site),val=n=>document.querySelector('input[name="'+n+'"]:checked')?.value,left=document.getElementById('left'),out=document.getElementById('out')
let saved={};try{saved=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
for(const [n,v] of Object.entries(saved)){const i=document.querySelector('input[name="'+n+'"][value="'+v+'"]');if(i)i.checked=true}
const letters=${pairs(items) ? "['A','B']" : "['A']"},names=s=>letters.flatMap(l=>[0,1,2,3].map(i=>s+'-'+l+'-'+i))${pairs(items) ? ".concat(s+'-pick')" : ''},missing=s=>names(s).filter(n=>!val(n))
const show=()=>{const n=sites.filter(s=>!missing(s).length).length;left.textContent=n+' of '+sites.length+' sites finished'}
document.addEventListener('change',e=>{saved[e.target.name]=e.target.value;try{localStorage.setItem(KEY,JSON.stringify(saved))}catch{}show()})
document.getElementById('copy').onclick=async()=>{const gap=sites.flatMap(missing)[0];if(gap){const el=document.querySelector('input[name="'+gap+'"]');el.closest('fieldset').scrollIntoView({block:'center'});el.focus({preventScroll:true});left.textContent='This one still needs an answer';return}
out.value=sites.map(s=>s+' '+letters.map(l=>l+[0,1,2,3].map(i=>val(s+'-'+l+'-'+i)).join('')).join(' ')${pairs(items) ? "+' '+val(s+'-pick')" : ''}).join('\\n');out.hidden=false;out.select();try{await navigator.clipboard.writeText(out.value);left.textContent='Copied. Paste it into the chat with Claude.'}catch{left.textContent='Press Ctrl+C to copy, then paste it into the chat.'}}
show()
</script></body></html>`
