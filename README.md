# FinePrint

**Understand before you commit.**

FinePrint is a free subscription decision intelligence platform that extracts trials, introductory rates, recurring charges, automatic renewals, minimum commitments, cancellation conditions, refund restrictions, hidden fees, and price increases before you agree to them.

## Architecture (Single-Process, Embarko-Compatible)

- **Frontend:** React + Vite + TypeScript + Tailwind CSS + PDF.js + Lucide React (`dist/`)
- **Backend:** One Express Node.js process (`dist-server/server/index.js`) serving both `dist/` static assets and `/api/*` endpoints
- **AI Extraction:** Official `@google/genai` SDK (server-side only, reading `GEMINI_API_KEY` and `GEMINI_MODEL`) + Zod v4 validation
- **Deterministic Engines:** Verbatim quote verification, integer minor-unit cost projections (1, 3, 6, 12 months), and actionable cancellation intelligence
- **No Docker, no WebSockets, no background workers**, tuned for Embarko's 256 MB memory limit.

## Environment Variables

Copy `.env.example` to `.env` for local live-AI testing:

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=your_configured_gemini_model
PORT=3000
```

Demo Mode works completely offline without any API key.

## Commands

```bash
npm install
npm run typecheck
npm test
npm run build
npm start
```

Development with hot reload:
- Terminal 1: `npm run dev:server`
- Terminal 2: `npm run dev`

## Reserved UI Ownership

Claude Free owns `src/components/fineprint-ui/`. See [CLAUDE_UI_CONTRACT.md](./CLAUDE_UI_CONTRACT.md).
Drop `FinePrintUI.tsx` and `fineprint-ui.css` into `src/components/fineprint-ui/` and rebuild — `src/App.tsx` integrates it automatically.

## Deploying to Embarko

1. Push/deploy this single root project to Embarko following `https://embarko.ai/docs/quickstart.md`.
2. Build command: `npm run build`
3. Start command: `npm start`
4. Server binds to `0.0.0.0` on `process.env.PORT`.
5. Set `GEMINI_API_KEY` and `GEMINI_MODEL` in Embarko's environment variables to enable live analysis (Demo Mode works even before keys are configured).
