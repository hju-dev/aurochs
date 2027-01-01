// What Henry offers for each problem: the measured fact, what it may mean for the business, the fix and its scope.
// Fixed text, so nothing here is written by a model. `effect` is always a possibility, never a figure or a promise.
import type { PageFacts } from './page.ts'
import type { Issue, LinksResult, PageSpeedResult, SslResult } from './tools.ts'

// `limit` is the one thing the buyer must know up front, in full sentences. The draft repeats it as written.
export type Offer = { effect: string; fix: string; included: string[]; excluded: string[]; limit: string; done: string }
type Entry = Offer & { check: string; measured: (data: never) => string }

// Site paths come from a stranger's page, so only plain ones are repeated.
const plainPath = (url: string) => {
  const path = new URL(url).pathname
  return /^[\w/-]{2,60}$/.test(path) ? path : null
}

// In the order a proposal should raise them.
export const CATALOG: Record<Issue, Entry> = {
  https_problem: {
    check: 'Secure connection (HTTPS)',
    measured: (d: SslResult) => (d.https ? "Your site's security certificate isn't valid." : "Your site doesn't open over a secure (HTTPS) connection."),
    effect: "Browsers may warn visitors that the site isn't secure.",
    fix: 'install a valid certificate and send every visitor to the secure address',
    included: ['Install or renew the certificate', 'Redirect the old addresses to the secure ones'],
    excluded: ['Moving to another host', 'Paid certificates'],
    limit: "I'd need access to your host or domain account.",
    done: 'The site opens without a browser security warning.',
  },
  broken_links: {
    check: 'Links on the home page',
    measured: (d: LinksResult) => {
      const paths = d.broken.map((b) => plainPath(b.url)).filter(Boolean).slice(0, 3)
      const count = d.broken.length === 1 ? 'One link on your home page leads to a page that' : `${d.broken.length} links on your home page lead to pages that`
      return `${count} can't be found${paths.length ? ` (${paths.join(', ')})` : ''}.`
    },
    effect: 'A visitor who follows a broken link may reach an error page instead of what they were looking for.',
    fix: 'fix or remove each broken link, and redirect any page that moved',
    included: ['Fix or remove every broken link on the home page', 'Redirect the old address of any page that moved', 'Check that each one opens the right page'],
    excluded: ['Writing new pages', 'Links on other pages'],
    limit: "This fix covers home page links only.",
    done: 'Every home page link to your own site opens a working page.',
  },
  no_contact_path: {
    check: 'A way to make contact',
    measured: () => 'I found no phone number, email address, contact form or contact link on the pages I checked.',
    effect: 'Someone ready to get in touch may give up looking.',
    fix: 'add clear contact details to every page',
    included: ['Contact details in the header or footer', 'A contact link in the menu'],
    excluded: ['A contact form (a separate job)', 'Email setup'],
    limit: 'A contact form would be a separate job.',
    done: 'A visitor can find how to reach you from any page.',
  },
  not_mobile_friendly: {
    check: 'Phone display setting',
    measured: () => 'Your home page is missing the setting that tells phones to fit the page to the screen.',
    effect: 'On a phone, the text may look tiny and visitors may have to zoom in to read it.',
    fix: 'add the setting and adjust the home page layout to fit a phone screen',
    included: ['Add the phone display setting', 'Adjust the home page layout for phones'],
    excluded: ['A redesign', 'Rebuilding the page', 'Layout changes on other pages'],
    limit: "If the page needs rebuilding, I'll tell you before I start.",
    done: 'The home page reads on a phone without zooming or scrolling sideways.',
  },
  slow_mobile: {
    check: 'Speed on a phone',
    measured: (d: PageSpeedResult) =>
      `Your home page scored ${d.median_performance} out of 100 for speed in Google's phone test${d.main_content_seconds ? `, and its main content took ${d.main_content_seconds} seconds to appear` : ''}.`,
    effect: 'Some visitors on phones may leave before the page finishes loading.',
    fix: "shrink the largest images and delay the scripts the page doesn't need at first",
    included: ['Find what slows the home page on phones', 'Compress and resize its images', "Delay scripts it doesn't need at first"],
    excluded: ['A redesign', 'Scripts that belong to the website platform or its apps', 'Speed work on other pages'],
    limit: "This fix doesn't include a redesign or your website platform's own scripts.",
    done: "You get before-and-after results from the same Google phone test.",
  },
  missing_meta: {
    check: 'Title and description for search',
    measured: (d: PageFacts) => `Your home page has no ${d.title ? 'description' : d.meta_description ? 'title' : 'title or description'} for search engines to show.`,
    effect: "Google may choose its own text for your search result, and it may not describe the business well.",
    fix: 'write a clear search title and description for the home page',
    included: ['Write the home page title and description', 'Add them to the site'],
    excluded: ['Titles and descriptions for other pages'],
    limit: 'This fix covers the home page only.',
    done: 'The home page has a title and description you approved.',
  },
}
