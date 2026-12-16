# MeetFlow — 방 기반 회의 정리 AI 에이전트

Next.js, Supabase, OpenAI로 회의방과 회의록, 결정 사항, 할 일을 관리하는 앱입니다. Cloudflare Workers의 OpenNext 어댑터로 서버 기능을 포함해 배포합니다.

## 기능

- 초대 링크로 회의방에 입장하고 멤버별 할 일을 연결
- 회의 메모와 녹취록을 분석해 요약, 결정 사항, 보류 안건, 할 일 추출
- 이전 결정과 새 결정의 충돌 및 확인이 필요한 할 일 표시
- `/myspace`에서 여러 방의 할 일을 모아 보고 개인 메모 관리

## 로컬 실행

1. `supabase/schema.sql`을 Supabase SQL Editor에서 실행합니다.
2. `.env.example`을 복사해 `.env.local`로 만들고 값을 입력합니다.
3. 의존성을 설치하고 개발 서버를 시작합니다.

```bash
npm install
npm run dev
```

필요한 환경 변수:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `OPENAI_API_KEY`

## Cloudflare Workers 배포

Cloudflare 대시보드에서 새 Worker를 만들거나, Wrangler를 인증한 뒤 다음 명령으로 배포합니다.

```bash
npm install
npm run deploy
```

배포 전 Cloudflare Worker의 **Build variables and secrets**에 위 세 환경 변수를 등록하세요. `OPENAI_API_KEY`는 secret으로 저장하고, `NEXT_PUBLIC_` 변수는 빌드와 Worker 런타임 양쪽에서 사용할 수 있게 설정해야 합니다. Supabase 프로젝트에서 `supabase/schema.sql`도 적용해야 방 생성과 데이터 저장이 동작합니다.

Cloudflare 설정은 `wrangler.jsonc`와 `open-next.config.ts`에 있습니다. `.env.local`, `.dev.vars`, 빌드 산출물은 Git에 올리지 않습니다.
