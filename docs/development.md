# Development Runbook

## Toolchain

On Nix, `nix develop` (or `direnv allow`) from the repo root provides `vp`, Node, JDK 17, `ollama`, `git-lfs`, and `OLLAMA_ORIGINS`.

## Environment variables

### Frontend (`frontend/`)

- Defaults to local demo mode (browser storage, no backend). Set `VITE_API_MODE=server` to connect to Spring.
- In `vp dev`, omitting `VITE_API_BASE_URL` defaults to `http://localhost:8080/api`. Plain HTTP is allowed only for loopback (`localhost`, `127.0.0.1`, `[::1]`).
- Production builds with `VITE_API_MODE=server` require `VITE_API_BASE_URL` to be an HTTPS URL or a root-relative path such as `/api`.

### Backend (`backend/`)

- Database: `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` (run local PostgreSQL with `docker compose up -d`).
- Floor plan storage: `FLOOR_PLAN_STORAGE_ROOT` (defaults to the system temp directory).
- Auth profiles: `local` (default) runs as `local-user` with no token. `prod` validates Cognito JWTs via `COGNITO_ISSUER_URI`.
- `./mvnw test` runs PostgreSQL via Testcontainers, so Docker must be running.

### Demo sign-in (`backend/` and `frontend/`)

Use the Spring `demo` profile with `VITE_AUTH_MODE=demo` on the frontend. `POST /api/auth/login` issues a token. Authenticated users see their own projects. The token expires after `DEMO_TOKEN_TTL` (default `PT12H`).

Supply `DEMO_ACCOUNTS` as comma-separated `name:bcryptHash` entries and `DEMO_JWT_SECRET` as a random signing key of at least 32 bytes. Spring rejects an empty account list or an invalid signing key. For a local demonstration, run from `backend/` with a throwaway password:

```bash
DEMO_HASH=$(htpasswd -nbB -C 10 demo 'local-test-password' | cut -d: -f2)
SPRING_PROFILES_ACTIVE=demo \
DEMO_ACCOUNTS="demo:$DEMO_HASH" \
DEMO_JWT_SECRET="<random signing key of at least 32 bytes>" \
./mvnw spring-boot:run
```

`POST /api/auth/signup` accepts `username` and `password` and returns `201` with the login token. The username permits 3 to 32 letters, digits, underscores and hyphens and is stored in lowercase. The password requires at least 8 characters and at most 72 bytes, and the database stores a bcrypt hash. A name already in use or reserved by demo configuration or local project ownership returns `409`. Reaching `DEMO_MAX_USERS` (default 200) returns `429`. Demo accounts have no password change, reset or token refresh.

## Playwright E2E

Install Chromium once:

```bash
cd frontend
vp install
vp exec playwright install chromium   # add --with-deps on Linux CI
```

| Command | Scope | Requirements |
|---|---|---|
| `vp run test:e2e` | Real Spring + disposable PostgreSQL + server-mode web | Java 17, Docker, Vite+ |
| `vp run test:e2e:local-ai` | Local-demo browser WebGPU AI flow (mocked Worker responses) | Vite+ |
| `vp run test:e2e:ollama` | Server-mode Ollama intent/confirmation flow (mocked Ollama HTTP) | Java 17, Docker, Vite+ |
| `vp run test:e2e:ollama:live --project=desktop` | Live `qwen3:4b` end-to-end round-trip (not run in CI) | Java 17, Docker, Vite+, local Ollama |

Filter by viewport or suite:

```bash
vp run test:e2e --project=desktop
vp run test:e2e --project=narrow --suite=uploads
```

Each runner allocates free ports, a disposable container, and temp storage, and tears them down on exit. Run one E2E suite at a time per checkout to avoid overwriting `playwright-report/` and `test-results/`.

## Local AI (Ollama and WebGPU)

- **Local demo (WebGPU):** Choosing `이 기기에서 AI 실행` downloads `Qwen3 0.6B ONNX` (~570MB) and runs inference in the browser via WebGPU.
- **Server mode (Ollama):** Choosing `이 PC의 Ollama 사용` calls `qwen3:4b` at `http://127.0.0.1:11434` from the browser; Spring validates and computes coordinates.

The [Korean command fixtures](ai/korean-layout-command-eval.json) and recorded [original](ai/qwen3-4b-results.json) and [rejection-aware](ai/qwen3-4b-reject-results.json) runs cover the same 100 commands. The original evaluation accuracy was 63.3% (19/30). After explicit rejection and catalog validation, it reached 80% (24/30), below the 90% target. The final development set scored 94.3% (66/70). Five evaluation commands still returned a proposal where a refusal was expected. Proposals require user confirmation before saving.

Run the optional live evaluation from `frontend/` with `KOKORO_LIVE_AI_EVAL=1 KOKORO_EVAL_ENVIRONMENT="equipment and model" vp test src/features/studio/local-ai.eval.live.test.ts`. The recorded results include the model and equipment details.

Configure Ollama and exact CORS origins (never use `*`):

```bash
ollama pull qwen3:4b
# macOS Ollama app (restart the app after setting)
launchctl setenv OLLAMA_ORIGINS "http://localhost:5173,https://kokoro-band.github.io"
# Or run from a terminal
OLLAMA_ORIGINS="http://localhost:5173,https://kokoro-band.github.io" ollama serve
```

Verify CORS preflight:

```bash
curl -i -X OPTIONS http://127.0.0.1:11434/api/chat \
  -H "Origin: http://localhost:5173" \
  -H "Access-Control-Request-Method: POST"
```

## GitHub Pages local preview

`.github/workflows/pages.yml` builds with `VITE_API_MODE=local` and `VITE_BASE_PATH=/kokoro/`. Preview the same build locally:

```bash
cd frontend
VITE_API_MODE=local VITE_BASE_PATH=/kokoro/ vp run build
VITE_BASE_PATH=/kokoro/ vp preview
```

Open `http://localhost:4173/kokoro/` (midterm slides: `/kokoro/presentations/midterm/`).
