# Beating Olive Trees — project tasks. Run `just` to list recipes.

# List available recipes
default:
    @just --list

# Install dependencies and git hooks
install:
    npm ci

# Start the Vite dev server (add ?debug to the URL for the debug panel)
dev:
    npm run dev

# Type-check and build for production into dist/
build:
    npm run build

# Serve the production build locally
preview:
    npm run preview

# Format all files with Prettier
format:
    npm run format

# Check formatting without writing
format-check:
    npm run format:check

# Lint with ESLint
lint:
    npm run lint

# Lint and auto-fix
lint-fix:
    npm run lint:fix

# Type-check all TypeScript projects
typecheck:
    npm run typecheck

# Run the test suite once
test:
    npm run test

# Run tests in watch mode
test-watch:
    npm run test:watch

# Run tests with a coverage report
coverage:
    npm run coverage

# Run the balance simulation bot (pass --all to list every worker unit)
simulate *args:
    npm run simulate -- {{args}}

# Benchmark the grove: layout build, world-data memory, spatial queries, streaming costs
bench:
    npm run bench

# Full quality gate: format, lint, type check and tests (run before every push)
check: format-check lint typecheck test
