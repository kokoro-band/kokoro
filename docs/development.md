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

## 시연용 인증

시연 배포에는 `demo` 프로파일을 사용합니다. 로그인 경로 `POST /api/auth/login`이 열리고 나머지 API는 발급된 토큰을 요구하며, 계정마다 자기 프로젝트만 볼 수 있습니다. 계정과 서명 키는 환경 변수로만 설정하며 둘 중 하나라도 없거나 서명 키가 32바이트보다 짧으면 서버가 시작하지 않습니다.

```bash
# 비밀번호 해시는 bcrypt 값입니다. 평문을 환경 변수에 넣지 않습니다.
HASH=$(htpasswd -nbB -C 10 demo '비밀번호' | cut -d: -f2)
SPRING_PROFILES_ACTIVE=demo \
DEMO_ACCOUNTS="demo:$HASH,guest:<다른 해시>" \
DEMO_JWT_SECRET="<32바이트 이상 무작위 문자열>" \
./mvnw spring-boot:run
```

화면에서 직접 가입할 수도 있습니다. `POST /api/auth/signup`에 아이디와 비밀번호를 보내면 계정이 만들어지고 바로 로그인 토큰을 돌려줍니다. 아이디는 영문과 숫자, 밑줄, 하이픈 3~32자이며 대소문자를 구분하지 않고 소문자로 저장합니다. 비밀번호는 8자 이상 72바이트 이하이고 bcrypt 해시로 `app_users` 테이블에 저장됩니다. 환경 변수로 등록한 계정과 예제 프로젝트를 가진 로컬 소유자(`LOCAL_USER_ID`, 기본 `local-user`)와 기존 프로젝트를 넘겨받은 `local-user`와 같은 아이디는 쓸 수 없고(409), 가입 계정이 `DEMO_MAX_USERS`(기본 200)에 이르면 가입이 거절됩니다(429). 비밀번호 변경과 재설정은 없습니다.

토큰 유효기간은 `DEMO_TOKEN_TTL`(기본 `PT12H`)입니다. 프론트는 `VITE_AUTH_MODE=demo`로 빌드해야 로그인 화면이 나옵니다.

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

## 데이터 보존과 삭제

#12의 기본안입니다. 서비스 코드에 기간을 고정하지 않으며 운영 배포 전에 팀이 확정합니다.

| 항목 | 기본안 | 현재 구현 |
|---|---|---|
| 도면 원본 | 프로젝트가 있는 동안 보관하고 변환이 끝나도 지우지 않습니다. 서버 변환은 아직 상태만 갱신하므로 이후 인식 기능이 원본을 다시 읽을 수 있어야 합니다. | 프로젝트 삭제 전까지 보관 |
| 프로젝트 삭제 범위 | 프로젝트와 공간, 가구 배치, 도면 작업 기록, 배치 제안 기록, 업로드한 모든 도면 원본을 지웁니다. | DB는 외래 키 연쇄 삭제, 파일은 즉시 정리 후 실패분 재시도 |
| 파일 정리 기록 | 파일 삭제에 성공하면 기록을 지웁니다. 파일 경로는 API에 노출하지 않습니다. | `floor_plan_file_cleanup` |
| 서버 로그 | 30일 보관 후 삭제합니다. 도면 내용과 인증 토큰은 로그에 남기지 않습니다. | 미적용. 운영 로그 수집은 배포 단계에서 설정 |
| DB 백업 | 자동 백업은 7일 보관을 제안합니다. 복구를 위해 따로 만든 수동 스냅샷은 운영자가 삭제할 때까지 남습니다. | 운영 환경의 자동 백업 기간과 수동 스냅샷 정리 일정은 배포 전에 확정 |
| 운영 파일 저장소 | 최소 구성은 서버 디스크와 스냅샷, 확장 단계에서 객체 저장소로 옮깁니다. | 서버 로컬 파일. 교체는 `FloorPlanStorage` 구현체 추가 |

백업 시점 이후에 삭제한 프로젝트는 과거 백업을 복원하면 다시 나타날 수 있습니다. 복원한 DB와 도면 파일을 사용자에게 공개하기 전에 삭제 요청이 반영됐는지 확인합니다. [AWS의 수동 DB 스냅샷 보관 안내](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_CreateSnapshot.html)

사진 크기 측정 서버는 [실행 안내](../photo-measure/README.md)를 따릅니다. 로컬 모델의 측정 결과와 채택 기준은 [한국어 명령 평가](ai/korean-layout-command-eval.md)에 있습니다. [AWS 시연 운영 문서](deployment-aws.md)에서 백업과 복원 절차를 확인합니다.
