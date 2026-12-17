# MeetFlow — 방 기반 회의 정리 AI 에이전트

Next.js, Supabase, Cloudflare Workers AI로 회의방과 회의록, 결정 사항, 할 일을 관리하는 앱입니다. OpenAI API 키가 있으면 OpenAI를 사용할 수 있고, Cloudflare 배포에서는 키 없이 Workers AI를 사용합니다.

## 기능

- 초대 링크로 회의방에 입장하고 멤버별 할 일을 연결
- 회의 메모와 녹취록을 분석해 요약, 결정 사항, 보류 안건, 할 일 추출
- 이전 결정과 새 결정의 충돌 및 확인이 필요한 할 일 표시
- `/myspace`에서 여러 방의 할 일을 모아 보고 개인 메모 관리

## 로컬 실행

1. Supabase 프로젝트에서 Authentication의 익명 로그인을 켭니다.
2. `supabase/schema.sql`을 Supabase SQL Editor에서 실행합니다. 방별 RLS 권한과 개인 메모 보호 정책도 함께 설정됩니다.
3. `.env.example`을 복사해 `.env.local`로 만들고 값을 입력합니다.
4. 의존성을 설치하고 개발 서버를 시작합니다.

```bash
npm install
npm run dev
```

필요한 환경 변수:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (기존 프로젝트는 `NEXT_PUBLIC_SUPABASE_ANON_KEY`도 지원)
- `OPENAI_API_KEY` (선택 사항. 지정하면 OpenAI를 사용하며, Cloudflare에서는 키가 없을 때 Workers AI를 사용합니다.)

## Cloudflare Workers 배포

Cloudflare 대시보드에서 **Workers & Pages → Create application → GitHub**로 이 저장소를 연결합니다. 배포 설정은 다음과 같이 지정합니다.

- 프로덕션 브랜치: `main`
- Build command: `npm run cf:build`
- Deploy command: `npm run cf:deploy`
- Root directory: 저장소 루트

`wrangler.jsonc`의 Workers AI 바인딩을 사용하므로 Cloudflare 배포에서는 OpenAI 키 없이 AI 분석이 동작합니다. Workers AI 무료 사용량은 하루 10,000 Neurons이며 한도를 넘으면 사용량이 초기화될 때까지 요청이 실패합니다. OpenAI를 쓰려면 `OPENAI_API_KEY`를 Worker secret으로 등록하면 됩니다. Supabase URL과 publishable key는 빌드 변수로 등록하세요. Supabase secret/service-role key는 브라우저 앱에 넣지 마세요. Supabase에서 익명 로그인을 켜고 `supabase/schema.sql`을 실행해야 방 생성과 데이터 저장이 동작합니다. AI 분석은 인증된 방 멤버만 사용할 수 있고 계정별 하루 20회로 제한됩니다.

Cloudflare 설정은 `wrangler.jsonc`와 `open-next.config.ts`에 있습니다. `.env.local`, `.dev.vars`, 빌드 산출물은 Git에 올리지 않습니다.

