# AGENTS.md

The project's own instructions are in `CLAUDE.md`. This file holds only the rules for automated code review.

## Code Review Rules

### KEEP: how its menus are operated (`src/keep/`, `docs/keep/`, `scripts/keep-*`)

- KEEP's menu screens (攻める・偵察・兵士・配置 and the sheets over the world) are played by pressing them (finger or mouse). That alone is enough.
- With a keyboard or a game controller they are moved round as a console game's menu is, and with nothing else: the arrows (a pad's d-pad) move the focus to the nearest control that way, Enter or Space (A) presses it, Esc (B) lets go of what is held and then goes back. See `docs/keep/ui/rules.md`, P-9.
- Do not ask for more keys: no letter shortcuts, no Enter that presses a screen's main button from anywhere, no "every action needs its own key". A finding that a screen "cannot be used with the keyboard alone" does not apply while the arrows reach every control and Enter presses it; `scripts/keep-game-shots.mjs` walks each menu screen with the arrows alone and fails when a control is not reached.
- Do flag a control the arrows cannot reach, a focus that is not shown (`:focus-visible`), or a plan (canvas) that keeps the arrows when nothing is left to choose that way.
- The raid's own controls (moving, aiming, shooting) are the fight's and outside this rule.
