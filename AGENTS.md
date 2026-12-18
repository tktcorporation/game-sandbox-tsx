# AGENTS.md

The project's own instructions are in `CLAUDE.md`. This file holds only the rules for automated code review.

## Code Review Rules

### Dusk: colours and sizes come from its tokens (`dusk/`, `docs/dusk/ui/`)

- A colour, a font size or a weight in Dusk's stylesheets is a token of `dusk/ui/tokens.js`, read as `var(--d-…)`. Flag a new hex or `rgb()` colour, a new `font-size` in px, or a weight off the scale; `npm run lint:dusk` freezes the old ones per file (`scripts/dusk-ui-baseline.json`), and the count only shrinks. See `docs/dusk/ui/rules.md`.
