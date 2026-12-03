# Reserved features (hidden, not deleted)

Unfinished or non-customer-ready systems remain in the repository but are **not** part of the main business product path.

| Area | Flag key | Reason |
|------|----------|--------|
| Flow feed / multi-media | `freshFlow` | Complex; not the business MVP |
| Shorts depth | `freshShorts` | Large surface; keep for later media product |
| Studio | `freshStudio` | Creator tooling; reserved |
| AI lab / training | `freshAiLab`, `freshTraining` | Research-heavy; not customer tools yet |
| Research / TrueMode | `freshResearch` | Valuable; not primary business UI |
| Mail | `freshMail` | Incomplete productisation |
| Treasury | `freshTreasury` | Financial surface needs careful productisation |
| Creator demo pages | `creatorDemoPages` | Marketing/demo, not core tools |
| Demo generators | `demoGenerators` | Marked off; prefer real business data |

## Policy

- Reserved features may still exist under `/lab` or feature-flag checks later.
- Production `main` is not rewritten by this branch until an explicit merge.
- Do not connect experimental engines to production without review.
- `freshdb` remains a separate repo and must not be treated as the live product database.
