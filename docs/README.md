# Beating Olive Trees — Documentation

**Beating Olive Trees** is a first-person, low-poly incremental game. You start by picking olives by hand
from one young tree next to your farmhouse. You finish when every olive on more than three million olive
trees is harvested: **3,207,705,060,500 olives** in all. A full playthrough should take **1–2 hours**.

The title comes from _vareo_, the traditional Mediterranean harvest where people beat the branches with
long poles so the olives drop onto nets.

## Documents

| Document                             | What it covers                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------- |
| [GAME_DESIGN.md](GAME_DESIGN.md)     | Vision, pillars, core loop, controls, world, base and shop, HUD, ending.        |
| [RESEARCH.md](RESEARCH.md)           | How olives are really harvested, and how the research maps to game mechanics.   |
| [UPGRADES.md](UPGRADES.md)           | The full shop catalogue: tools, nets, carrying, movement, automation, value.    |
| [ECONOMY.md](ECONOMY.md)             | Numbers, formulas, pacing targets, balance simulation and its results.          |
| [ART_DIRECTION.md](ART_DIRECTION.md) | Low-poly style, palette, lighting, and the procedural three.js asset list.      |
| [ARCHITECTURE.md](ARCHITECTURE.md)   | Tech stack, module layout, game loop, world scale strategy, save system, tests. |
| [DEVELOPMENT.md](DEVELOPMENT.md)     | Local setup, `just` recipes, tooling, git hooks, conventions, CI.               |
| [ROADMAP.md](ROADMAP.md)             | Implementation phases, from foundations to release, with checklists.            |

## How to use these documents

- Read in this order: `GAME_DESIGN` → `UPGRADES` → `ECONOMY` → `ARCHITECTURE` → `ROADMAP`.
- The data tables in `UPGRADES.md` and `ECONOMY.md` are the **source of truth for the first implementation**.
  Once they are in code (`src/config/`), the code is authoritative. Keep the documents in sync when tuning.
- Any change to the design during implementation must update the affected documents in the same pull request
  (see `AGENTS.md`).
