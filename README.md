# Beating Olive Trees

A first-person, low-poly incremental game about harvesting **every olive** in a grove of over three million olive
trees: 6,207,705,060,500 olives. You start by picking one olive at a time by hand and end with orbital shakers and
time-looping poles. A playthrough takes about 1–2 hours.

**Play it at https://t1b4lt.github.io/beating-olive-trees/** (desktop browser with WebGL2, mouse and keyboard).

Built with TypeScript, Vite and three.js. All assets are generated procedurally in code.

## Quick start

Requirements: Node.js 22+ (see `.nvmrc`), npm and [just](https://github.com/casey/just).

```sh
just install   # install dependencies and git hooks
just dev       # start the dev server at http://localhost:5173
just check     # format, lint, type check and tests (run before every push)
```

Run `just` to list every recipe. More details are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Documentation

Everything about the game's design, research, economy, architecture and roadmap is in [`docs/`](docs/README.md).
