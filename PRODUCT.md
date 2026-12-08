# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
One person, the owner, working alone on eDiscovery: legal holds, collection, search and export across Microsoft 365 (Purview), Slack and Google Workspace. They hand a task to an AI team in plain Korean and watch it work live, then take the deliverables (procedures, checklists, KQL queries, scripts, reviews) into their real admin consoles.

## Product Purpose
A local web app that turns Claude Code into a visible team. Max, the project manager, reads the request, writes a plan, and calls specialist sub-agents. Each agent walks to its desk in a pixel-art office and its speech bubble shows the tool call it is really making. Success: the owner gets correct, defensible eDiscovery deliverables and can see at every moment who is doing what.

## Positioning
Every robot is a real Claude Code sub-agent with only the tools of its trade, running on the owner's own machine and subscription. The office is a live readout of real tool calls, not an animation.

## Operating Context
- Runs on `127.0.0.1:4848`, opened in a desktop browser next to the owner's admin consoles. Desktop first; a vertical 9:16 mode exists for filming.
- Departments: Microsoft Purview, Slack, Google Workspace, documents, document review, code, code review, security, research, misc. Max coordinates.
- Office rules and missions live in the project's own `Documents/` folder (git-ignored), not shared with other projects. Deliverables are opened in an in-app viewer (markdown, HTML preview in a sandbox, code, versions).
- Risky actions (shell commands) pause the agent; the owner answers yes or no.
- A mission can be replayed from its log without spending the subscription.

## Capabilities and Constraints
- Interface language: Korean, informal-polite (해요체), short sentences.
- The pixel-art office canvas (352 × 256, drawn in code) is out of scope for redesign; it stays exactly as it is. Only the chrome around it is redesigned: top bar, side panel, Max dialog and input, modals and viewers, toasts.
- Pixel signs inside the canvas use a 3×5 Latin font and cannot show Hangul.
- Light runtime: no heavy UI libraries, React + plain CSS.
- Never show full paths or the user name on screen.
- Keyboard shortcuts (F, V, T, C, N, J, M, H, Esc) must keep working.

## Brand Commitments
None. The previous VibesMoney orange identity is not binding.

## Evidence on Hand
No real customers, testimonials or metrics. Example missions in the UI are illustrative eDiscovery tasks.

## Product Principles
- Show the real work: every visible state maps to a real agent action or file.
- The owner stays in control: plans, permissions and deliverables are always one glance away.
- Correctness over flourish: deliverables must be defensible, so the interface reads as calm and precise.
- The office is the star; the chrome frames it and gets out of the way.
