# UDVAB 3.0 contributor guide

## Mission and scope

IEEE Dibrugarh University Student Branch runs this technology festival. Visitors should find reliable event information, notices and registration links quickly. Approved organizers should be able to publish from a phone. Read docs/UDVAB-3.0-PRD.pdf (launch scope version 1.1), README.md and the relevant reference images before changing a feature. The README describes the original hybrid hero kit.

Phase 02 covers public homepage and navigation, static hero imagery and typed sample content. Keep /design-system development-only. Wait for approval before implementing the interactive scene, full event pages, organizer tools, authentication or data layer. Reference dates, venues, artwork, event names and copy are illustrative. Confirm content and obtain official IEEE branding before launch.

## Human-operated workflow

The human developer handles all terminal commands, dependency installation, Git operations and routine verification. Stay on the existing develop branch. Do not run shell commands, Git, installs, builds, lint, tests or servers. Use direct file editing and inspect only necessary files. Provide concise manual commands for the developer at handoff. The commands below are for the human developer.

## Development

- Work directly at the repository root. Use npm, Node 24 LTS and the tracked package-lock.json. Run `npm ci` on a clean checkout, then `npm run dev`. Keep local work private until publication is explicitly requested.
- Use Next.js App Router, React, strict TypeScript, Tailwind CSS, ESLint, Lucide React, GSAP, Three.js, React Three Fiber and Drei. Use next/font/local with the installed Fontsource files.
- Keep route entries thin. Put public routes under src/app/(public), organizer routes under src/app/manage and reusable views in src/components/{ui,layout,home,scene}. Use src/lib/animation for motion utilities, src/config for constants, src/types for shared contracts, src/services for data access and src/mocks for isolated fixtures.
- Prefer server components. Add client boundaries only for state, browser APIs or interactions. Use named exports for components, PascalCase for component names, camelCase for functions, explicit props and @/ imports. Keep route conventions required by Next. Avoid any, unchecked casts and unrelated dependency changes.
- Keep browser-only libraries out of the initial static render. Clean up listeners, timelines and rendering resources. Use server time for publication, expiry and registration. Store precise instants and display Asia/Kolkata (IST). Keep public changes fresh within 60 seconds, including open tabs.

## Design and accessibility

Use src/app/globals.css tokens. Canvas #F2F0EB, paper #FAF9F6, ink #101010, secondary #525252, accent #FF5000, dark #121212 and line #B8B5AF. Set bold condensed headings in Anton, body in Space Grotesk and technical labels in IBM Plex Mono. Reuse Container, SectionHeading, IndustrialStripes, Badge, Divider, Button, TextInput, TextArea, Select and LoadingIndicator. Use thin rules, rectangular controls, triple orange slashes, a four-pixel spacing scale and fluid type. Avoid decorative gradients, glass panels and rounded cards.

Target WCAG 2.2 AA. Use semantic landmarks, logical headings, native controls, associated labels and errors, text status, meaningful alternatives and visible keyboard focus. Keep touch targets generous. Check text contrast, especially orange against light surfaces. Keep essential information live and accessible without motion. Test mobile-first at 360, 390, 768 and 1440 px, portrait and landscape, with zoom, keyboard and reduced motion. Prevent horizontal overflow.

## Preserve the kit

Never delete, overwrite, regenerate or reformat the supplied files. Keep README.md, docs/, reference/ (including UDVAB-Hero.mp4), source/ (Blender scripts and lab source) and src/hero-motion.mjs intact. Only public/ serves static assets. Preserve public/branding/{wordmark,favicon}.svg drafts, public/images/{Lab,Mobile,Still}.webp and public/models/{robotic-arms,mechanical-doors}.glb with exact casing.

For the future hybrid 3D homepage, follow the README camera and lighting. Align Lab.webp and the transparent canvas in one 16:9 box. Use both original GLBs, transforms and the supplied bindHero adapter with fresh scenes. Keep PortalMask depth behavior and a single render pass. Seek normalized scroll in both directions without locking scroll. Provide a direct skip, live HTML and a single title. Use Mobile.webp alone in portrait and Still.webp on desktop for reduced motion, slower devices or WebGL failure. Dispose on teardown.

## Identity, privacy and publishing boundaries

- Supabase is planned for content, storage and organizer authentication via Google. Keep /manage unlisted, noindex and absent from public navigation, search and sitemaps. Leave /admin returning 404. Route secrecy grants no access.
- Raktim Sonowal is the sole initial owner. Privately verify the designated Google identity and bind its authenticated ID once through restricted setup. Disable setup afterward. Never grant privileges by name, first login or client assertions.
- Only the owner manages admin access, branding, settings and full audit history. Require active approved membership on every protected request, including uploads. Enforce server, database row and storage policies with default denial. Revocation takes effect on the next request.
- Support voluntary owner-initiated transfer to an active admin with fresh verification, expiry, cancellation, explicit acceptance and atomic role changes. Maintain one owner and audit changes. Emergency succession is deferred. No automatic promotion or recovery nominee.
- Google Forms exclusively handles participant registration. Store only validated approved external form URLs. No participant data, imports, Sheets access, payments, counts or submission confirmations. Hide registration for missing links, closed, cancelled or overdue events.
- Keep drafts, scheduled media, private records and keys off public clients. Validate uploads and external links server-side. Keep secrets out of source, logs, fixtures and NEXT_PUBLIC_* values. Never commit credentials or environment files.

## Verification

Run `npm run typecheck`, `npm run lint` and `npm run build`. Smoke-test development startup, assets, font loading, responsive layouts, focus, disabled controls and production 404 for /design-system. Check Git changes for accidental asset edits and secrets. Report failures and untested cases. As features land, add tests for PRD page 9, including permission changes, ownership transfer, publication timing, registration boundaries, failed saves, conflicting edits, fallback rendering and reversed scroll.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
