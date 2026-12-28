# Infinite — Never-Stop Agent + Approval Firewall

> Built for **Fly.io Hack-mas 2026**

## What Is Infinite?

**Infinite** is an autonomous, end-to-end Product Manager agent with a built-in **Approval Firewall**, running on persistent **Fly.io Sprites**. Given a single instruction and a budget (via the Web App, voice, Telegram, or Slack), Infinite plans the entire deliverable, spawns specialized workers on its own Sprite computer, verifies quality, pauses for human approval on risky actions, and delivers verifiable proof.

## What Does It Do?

Most AI agents stop at a rough draft or act without oversight. Infinite runs a continuous **6-step loop** with 48-hour checkpoint resilience:

1. **1 Instruction + Budget** — Users submit a goal via text, Deepgram voice on the Web App, Telegram, or Slack (authenticated via WorkOS).
2. **PM Brain Plans & Forms Team** — Gemini breaks the goal into a complete checklist, recalls context from Pinecone memory, and assigns specialist roles.
3. **Workers Execute on Fly.io Sprite** — Persistent Sprite computers run coding and non-technical workers while API keys stay outside the Sprite via Sprites Connectors.
4. **Quality Gate & Fix Loop** — The PM Brain inspects every output against the user's goal, rejecting weak or incomplete work until it passes.
5. **Approval Firewall (Safety Gate)** — Before any risky action (send, pay, delete, deploy, or submit), Infinite auto-snapshots the Sprite, pauses, and sends an exact preview to the Web App, Telegram, or Slack for tap or voice approval.
6. **Verified Proof Receipt** — Final files, live screenshots, test logs, and a cost summary are saved to Box, with a 100% completion receipt sent back to the user.

## Key Guardrails

- **No Fake Done** — Every deliverable requires verifiable proof before completion.
- **Keys Stay Outside the Sprite** — Credentials are managed via Sprites Connectors, never exposed inside the execution environment.
- **48-Hour Resilience & Budget Cap** — Every step writes a checkpoint (git snapshot, state JSON, and Pinecone memory) and enforces a hard budget cap.

## License

This project is licensed under the [MIT License](LICENSE).
