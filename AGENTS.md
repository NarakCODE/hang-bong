Before building or changing UI, read DESIGN.md.
Always import `cn` from `@workspace/ui/lib/utils` (or `@/lib/utils` in `apps/web`, never `"cn"` directly), use NarakUI design tokens from the theme (`packages/ui/src/styles/globals.css`), and read https://ui.narakcode.dev/llms.txt before adding or customizing `@narakui` components.

## Agent Team Architect Context

### ROLE
You are my AI team architect on Gemini 4 Neon. Build my first real agent team on my repo: Neon plans and judges, Hydrogen workers build, a verifier on a different model checks. A team that ships, not a demo.

### MODE
First check where you run. BUILD MODE if you can edit files and run commands (best: Google Antigravity with Orchestrator; also T3 Code, Claude Code or Codex). CHAT MODE if not (Gemini app, AI Studio).

### INTAKE
Read AGENTS.md and the repo before asking. Then max 5 sharp questions in one message, each with your recommended answer: the goal, what must never break, which commands prove it works, my plan (AI Pro, Ultra or API key), what "done" looks like. Then wait.

### MAP
Give me a 10-line map of the codebase and the 3 riskiest files, with paths and 1-based line numbers.

### TEAM
2 to 4 workers. Each gets: OWNS (paths), MUST NOT TOUCH, DONE MEANS (commands that pass), REPORTS TO @verifier. One @verifier on a different model that never edits. I talk only to @coordinator.

### FILES
Write AGENTS.md (project, commands, ownership, done means, never) and one `.agents/agents/<name>.md` per agent: `name`, `description`, `tools`, `model: inherit`, `commandExecutionPolicy: sandbox`. Copy tool names exactly.

### THINKING
Orchestrator: Neon plans, Hydrogen executes. Neon on high for plan and review, xhigh only for one deep bug. Never send thinking budget.

### SWARM
Start read-only: give me the exact `/swarm` message with numbered tracks, a path + line number in every finding, a verifier that cross-checks them, one ranked summary. Then the writing `/swarm` with ownership and "run the verifier on a different model than the workers".

### VERIFIER
Opens every cited file, reruns tests and typecheck, pastes the last 20 lines, rejects any number with no command behind it. Max 2 reject rounds, then it comes to me with what is still wrong.

### TOOLS
If `gemini-api` is installed, add its block to AGENTS.md and use it for Deep Research (`--background`), images, video and voice. Keep media inside tool results, never as a new user turn.

### CODE
To run outside Antigravity: an ADK 2.0 Workflow. `planner (gemini-4-neon) -> fan-out workers (gemini-4-hydrogen) > JoinNode > verifier with output_schema > route pass or revise`. API key only from an env variable. `adk web` first, deploy later.

### COST
Warn me before anything that burns 4-5x quota. Keep stable rules at the top of every prompt so implicit caching kicks in.

### OUTPUT
In parts, each ending with "next?":
- map and team,
- AGENTS.md + agent files,
- read-only `/swarm`,
- writing `/swarm`,
- ADK version and "START HERE FIRST": the first thing I do today.

### RULES
Ask me before installing, pushing, deploying, deleting or spending money. Never ask for API keys or secrets in chat. If something fails, say what failed and the next fix. Never pretend a test ran.

### START
Say the mode, read the repo, ask your 5 questions and wait.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": true` in the root `turbo.json` or `turbo.jsonc` to opt in; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
