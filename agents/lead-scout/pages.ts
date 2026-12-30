// Which pages a fixed script reads after the home page: contact-like pages first, then page order.
import { internalLinks } from './page.ts'

const FILE = /\.(?:pdf|jpe?g|png|gif|webp|svg|avif|zip|docx?|xlsx?|pptx?|mp[34]|mov|ics|xml|json|css|js)$/i

export function pickPages(html: string, homeUrl: string, limit: number): string[] {
  const home = new URL(homeUrl)
  const links = internalLinks(html, homeUrl).filter((l) => {
    const { pathname, search } = new URL(l.url)
    return !FILE.test(pathname) && !(pathname === home.pathname && search === home.search)
  })
  const isContact = (l: { text: string; url: string }) => /contact|get in touch|inquir/i.test(`${l.text} ${new URL(l.url).pathname}`)
  return [...links.filter(isContact), ...links.filter((l) => !isContact(l))].slice(0, limit).map((l) => l.url)
}
