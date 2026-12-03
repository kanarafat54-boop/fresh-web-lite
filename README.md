# Fresh Web Lite — Business (Local First)

**Built in Kampala. Solve local problems first. Scale to global solutions.**

This branch reorganises Fresh Web Lite into a **business site** focused on tools that help real people and businesses in Kampala, Uganda — then expand outward.

## Mission

1. **Local first** — useful tools for Kampala traders, shops, freelancers, and service providers.
2. **Hide unfinished work** — experimental platform features stay in the codebase but are not shown in the main product path until they are ready.
3. **Reserve, do not lose** — advanced AI, Flow, Studio, research, and training systems remain available under reserved flags / lab routes.
4. **Honest scope** — ship small, working business tools before claiming a universal platform.

## Business tools (priority order)

| Tool | Local problem (Kampala) | Status on this branch |
|------|-------------------------|------------------------|
| Business profile | Digital presence for informal + formal businesses | Foundation |
| Customer chat (AI-assisted) | Answer common questions in English / local context | Planned |
| Simple catalog / price list | “What do you sell / offer today?” | Planned |
| Payment request helper | Mobile-money friendly payment asks | Planned |
| Local directory | Find nearby services | Planned |

## Feature policy

- **Main product path** (`/` and business routes): only finished or actively shipped business tools.
- **Reserved** (code kept, UI hidden): Flow/shorts advanced surfaces, Studio, training pipelines, experimental AI labs, pure demos.
- **Deprecated** (scheduled for removal): root one-off patch scripts and dead demo scaffolding that are not part of the product.

See:
- `src/config/featureFlags.ts` — what is on / off / reserved
- `docs/business/local-first.md` — product direction
- `docs/business/reserved-features.md` — what is hidden and why

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3000

Business home: `/business`

## Branch

All local-first business reorganisation happens on **`business/local-first-kampala`**.  
`main` is not modified by this work until reviewed and merged deliberately.

## Related

- Live product DB: Supabase project **Fresh Web Lite** (`fwbbyowalnfckpmbutcz`)
- Independent DB research: private repo **freshdb** (Phase 0 only; not production)
- Deploy: Vercel project **fresh-web-lite**
