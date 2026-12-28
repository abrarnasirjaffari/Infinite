# Infinite Architecture

Infinite separates user control, credentials, and execution into four clean layers:

1. **Public Website (`apps/website`) & WebApp / Desktop (`apps/webapp`, `apps/desktop`)**
   - Calm visual workspace inspired by pen.dev and muse.ai so both non-technical users and engineers can start goals, watch live previews, and approve risky actions in plain English.
   - Connects over HTTP + WebSocket to the Control Plane (`apps/api`), plus Telegram & Slack bots for 1-tap phone approvals.
2. **Control Plane & Approval Firewall (`apps/api`)**
   - Intercepts high-risk actions (`deploy`, `send`, `pay`, `delete`, `submit`), triggers a native Fly.io Sprite snapshot, pauses execution, and waits for verified human sign-off.
   - Enforces hard budget caps and streams live updates to Web, Desktop Tray, Telegram, and Slack.
3. **Fly.io Sprite Computer (`sprite/`)**
   - Persistent Firecracker Linux sandbox running OpenCode, Claude Code, and Gemini workers.
   - **Zero raw API keys inside the Sprite:** external credentials are injected strictly outside the sandbox via **Sprites Connectors** (`sprite/connectors.json`).
4. **Brain, Memory & Verified Proof**
   - **Google Gemini** plans and runs the Quality Gate fix loop.
   - **Pinecone** stores 48-hour task memory and style lessons.
   - **Box** archives final deliverables, screenshots, test logs, and the immutable Proof Receipt.
   - **WorkOS** verifies identity & permissions; **Deepgram** powers voice instructions and voice approval; **PostHog** tracks speed and quality metrics.
