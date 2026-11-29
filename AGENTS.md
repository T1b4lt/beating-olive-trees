# Coding Agents Guidelines

## Main Guidelines

- Write modular, reusable, and maintainable code.
- Follow consistent coding standards and best practices.
- Write clear and concise documentation for all code.
- Ensure code is well-tested and handles edge cases.
- Prioritize readability and simplicity over cleverness.
- Keep functions and classes focused on a single responsibility.
- Use best patterns and practices for the respective programming languages and frameworks being used.
- Write code, comments and documentation that are clear and easy to understand and in English.

## Tools

- Use `npm` for managing JavaScript dependencies.
- Use `vitest` for testing JavaScript code.
- Use `prettier` for formatting JavaScript code.
- Use `eslint` for linting JavaScript code.
- Use `husky` for managing and maintaining consistent code quality checks for both backend and frontend code.
- Use `git` for version control
- Use `just` for managing project-specific commands and tasks.
- Use `three.js` for 3D low poly graphics and assets in JavaScript.

## Best Practices

- Always check format and lint for both Python and JavaScript code.
- Write tests for both backend and frontend code to ensure correctness and catch regressions early.
- The documentation should be kept up-to-date and provide clear guidance on how to use and maintain the code. Always check and update the documentation as the code evolves.

## Project Structure

WIP

## Before pushing

- Run `just check` (format, lint, type check, tests).

## Working on the Roadmap

- Implement one roadmap phase (or a clear subset of it) at a time, in order.
- Follow the design in `docs/`. If the implementation needs to diverge, update the affected documents in the same
  change and explain why.
- Tick completed items in `docs/ROADMAP.md` and update the phase status.

## Workflow per phase

Every phase follows the same Git workflow:

1. **Branch**: start from an up-to-date `main` and create a branch named `feat/phase-X-<short-name>` (for example `feat/phase-0-foundations`).
2. **Work**: implement the phase on that branch with conventional commits, ticking items in this roadmap as they are completed.
3. **Pull request**: when the phase meets the definition of done, push the branch and open a pull request to `main` on GitHub.
4. **Review**: the supervisor reviews the pull request. Feedback is addressed with new commits on the same branch.
5. **Merge**: only after the supervisor gives the OK, merge (squash) the pull request into `main`.
6. **Sync and clean up**: update the local `main` (`git checkout main && git pull`) and delete the phase branch both on the remote (`git push origin --delete feat/phase-X-...`) and locally (`git branch -d feat/phase-X-...`).
