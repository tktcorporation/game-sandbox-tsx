# Agent instructions

`CLAUDE.md` is the shared source of truth for project guidance. Read and follow it.
This entry point is for Cursor, Codex, Claude Code, and other AGENTS.md-aware tools.

## Layout

| Path                   | Role                                                             |
| ---------------------- | ---------------------------------------------------------------- |
| `CLAUDE.md`            | Project overview, commands, architecture                         |
| `.claude/skills/`      | Task skills (Claude Code and Cursor both load these)             |
| `.claude/rules/`       | Behavioral rules (SSOT)                                          |
| `.claude/hooks/`       | Shared hook scripts + `manifest.json` (SSOT for wiring)          |
| `.cursor/` / `.codex/` | Generated / thin adapters — see `.claude/guides/tools/cursor.md` |

When a task matches a skill description, read that skill under `.claude/skills/` and follow it.
When changing code, also apply the relevant files under `.claude/rules/`.
For work spanning multiple steps or sessions, read `.claude/rules/agent-work-discipline.md`
and any applicable `.claude/rules/project/` files before acting.
To change hook wiring or Cursor rule wrappers, edit the SSOT and run `pnpm agent-adapters:generate`.

For cloud sessions using `functions.exec`, read `.claude/guides/tools/cloud-review.md`
before creating a PR. Use its guarded creation wrapper; repository hook files alone
do not establish that the host intercepts nested tool calls.

## Code Review Rules

### KEEP: how its menus are operated (`src/keep/`, `docs/keep/`, `scripts/keep-*`)

- KEEP's menu screens (攻める・偵察・兵士・配置 and the sheets over the world) are played by pressing them (finger or mouse). That alone is enough.
- With a keyboard or a game controller they are moved round as a console game's menu is, and with nothing else: the arrows (a pad's d-pad) move the focus to the nearest control that way, Enter or Space (A) presses it, Esc (B) lets go of what is held and then goes back. See `docs/keep/ui/rules.md`, P-9.
- Do not ask for more keys: no letter shortcuts, no Enter that presses a screen's main button from anywhere, no "every action needs its own key". A finding that a screen "cannot be used with the keyboard alone" does not apply while the arrows reach every control and Enter presses it; `scripts/keep-game-shots.mjs` walks each menu screen with the arrows alone and fails when a control is not reached.
- Do flag a control the arrows cannot reach, a focus that is not shown (`:focus-visible`), or a plan (canvas) that keeps the arrows when nothing is left to choose that way.
- The raid's own controls (moving, aiming, shooting) are the fight's and outside this rule.
