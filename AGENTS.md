# Imgcli

## Brand & Copyright

- Brand name: `Imgcli`
- CLI command: `imgcli` (npm package: `@imgcli/cli`)
- Website: `https://imgcli.com`
- Tagline: `Premium Visual Assets for AI Agents` — `Create images, motion graphics, and videos with your AI agent.`
- Copyright header: `Copyright (c) 2026 Ricky (Imgcli) <https://imgcli.com>`
- Brand logo assets live in `brand/`.

## Workspace Layout

- `packages/cli`: TypeScript CLI (`@imgcli/cli`), zero-browser Satori + sharp visual recipe & motion engines, stock/gen/prep commands, and tests (`vitest`).
- `apps/web`: Static Astro SSG showcase & documentation site deployed on Cloudflare Workers Static Assets (`imgcli.com`).
- `skills/imgcli/SKILL.md`: Canonical agent skill bundled into `@imgcli/cli` on build.

## Verification Commands

```bash
pnpm run lint
pnpm run typecheck
pnpm run build
pnpm test
```
