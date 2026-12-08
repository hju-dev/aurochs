# 23. /aurochs is React components inside the Next.js site

Date: 2026-12-08

## Status

Accepted. Records what changed when the portfolio moved to Next.js (hju-dev/portfolio, Nov 16, 2026). Supersedes the build part of ADR-0013 ("built with Vite in the site repo's `lab/` folder"). ADR-0013's choice of React + TypeScript, ADR-0011's snapshot design and ADR-0006's `/api/lab` route are unchanged.

## Decision

/aurochs is a Next.js page, `src/app/(inner)/aurochs/page.tsx`, rendering the React components in `src/components/lab/`, with the site's design tokens. There is no separate Vite build and no `lab/` folder. `/api/lab/state` is a Next.js route handler that still reads only the Upstash snapshot. Component tests use Vitest and React Testing Library in the portfolio repo.
