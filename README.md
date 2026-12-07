# Taskmaster

A personal task manager: local-first, zero setup, one native window. Built with Tauri 2, React 19, and SQLite.

## Prerequisites

- macOS with Xcode Command Line Tools (`xcode-select --install`)
- Node 24 (`fnm`/`.nvmrc` is used on the dev machine)
- Rust stable with `clippy` and `rustfmt`

## Development

```sh
npm install
npm run tauri dev
```

## Checks

```sh
npm run check   # Biome lint/format check, TypeScript, Vitest
npm run build   # production frontend build
```

## Project layout

```
src/                 React UI
src-tauri/           Tauri shell + Rust commands (thin; logic lives in crates/taskmaster-core)
crates/              Rust core (added in Step 4)
```

## Docs

- Design and decisions: `~/.opencode/plan/taskmaster-v1-design.md`
- Step-by-step build plan: `~/.opencode/plan/taskmaster-build-plan.md`
- Current progress: `PROGRESS.md` (local, intentionally not committed)
