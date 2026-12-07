# Taskmaster

A personal task manager: local-first, zero setup, one native window. Built with Tauri 2, React 19, and SQLite.

## Prerequisites

- macOS with Xcode Command Line Tools (`xcode-select --install`)
- Node 24 (`fnm`/`.nvmrc` is used on the dev machine)
- Rust (pinned by `rust-toolchain.toml`) with `clippy` and `rustfmt`

## Development

```sh
npm install
npm run tauri dev
```

The database lives in the platform app-data directory (`~/Library/Application Support/com.taskmaster.app/taskmaster.db` on macOS). Set `TASKMASTER_DB` to use a scratch database instead:

```sh
TASKMASTER_DB=/tmp/taskmaster-dev.db npm run tauri dev
```

## Checks

```sh
npm run check        # everything below
npm run check:web    # Biome lint/format check, TypeScript, Vitest
npm run check:rust   # cargo fmt --check, clippy (-D warnings), core tests
npm run build        # production frontend build
```

## Project layout

```
src/                 React UI
src-tauri/           Tauri shell + Rust commands (thin; logic lives in crates/taskmaster-core)
crates/              Rust core (taskmaster-core): model, store, service, migrations
```

## Docs

- Design and decisions: `~/.opencode/plan/taskmaster-v1-design.md`
- Step-by-step build plan: `~/.opencode/plan/taskmaster-build-plan.md`
- Current progress: `PROGRESS.md` (local, intentionally not committed)
