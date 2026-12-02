# Multi-Layer Technical SEO Governance (대규모 멀티레이어 아키텍처 SEO 거버넌스 Skill)

[English](./README.md) | [繁體中文](./README.zh-TW.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja.md) | **한국어** | [Español](./README.es.md) | [Français](./README.fr.md)

> 안내: 이 저장소의 기준 문서는 영문 [README.md](./README.md)이며, 번역본은 최신 변경 사항이 다소 늦게 반영될 수 있습니다.

> **대규모·다중 팀·멀티레이어 SSR 웹사이트(CDN / Gateway / Nginx + 백엔드 API + SSR 프론트엔드 + CMS 데이터 계층)**를 위한 Technical SEO Agent Skill입니다. Claude Code에서 검증되었으며, `SKILL.md` 형식을 지원하는 다른 AI 개발 도구에서도 사용할 수 있습니다.

---

## 왜 이 Skill이 필요한가요?

공개된 대부분의 SEO Skill은 타이틀 길이, meta 태그 작성법 같은 기초 체크리스트에 집중합니다. 하지만 이런 일반 지식은 최신 코딩 에이전트가 이미 잘 알고 있습니다.

실제 대규모 조직과 다계층 인프라 환경에서는 아키텍처가 복잡하고 배포가 잦기 때문에 **시간이 지나면서 SEO 시그널이 자연스럽게 어긋나거나 충돌하기 쉽습니다**:

1. **다계층 리다이렉트와 URL 규칙의 불일치**
   CDN, Gateway/Nginx, SSR 미들웨어, SPA 내부 링크, XML 사이트맵이 서로 다른 팀과 계층에 분산되어 있으면, 한 계층의 변경이 다른 계층에 반영되지 않아 다중 리다이렉트, `301`/`308` 대신 `302`/`307` 혼용, 비-canonical URL로의 착지, HTML과 HTTP `Link` 헤더 간 canonical 충돌이 쉽게 발생합니다.
2. **레거시 공존 및 라우팅 경계 문제**
   점진적 마이그레이션(Strangler-Fig)이나 마이크로 프론트엔드 환경에서는 신규 라우트 프리픽스 누락으로 레거시 404가 발생하거나, 과도한 와일드카드 프리픽스가 사이트맵 같은 정적 자산을 가리거나, Edge와 앱 계층에 중복 리다이렉트가 남기 쉽습니다.
3. **부서 간 합의된 트레이드오프의 의도치 않은 되돌림**
   검색 엔진 일반 권장 사항은 제품/SEO 기획 스펙이나 보안·봇 차단 규칙(Referer 정책, WAF 속도 제한 등)과 충돌할 수 있습니다. 의사결정 잠금(Decision Lock)과 공식 변경(supersede) 절차가 없으면, 선의의 "표준화 수정"이 합의된 규칙을 반복해서 되돌립니다.
4. **상태 코드·캐시·크롤링 제한으로 인한 트래픽 급감**
   백엔드의 모든 `4xx`(`401`/`403`/`408`/`429` 포함)를 일괄 `404`로 매핑하거나, 배포 시 `noindex`/`none` 또는 `X-Robots-Tag`가 유출되거나, CDN이 오류 페이지를 캐싱하거나, 검증된 크롤러에 `429`를 반환하거나, 사용자 입력 검색 URL이 무제한 `200`으로 노출되는 문제는 단순 meta 오류보다 훨씬 큰 타격을 줍니다.
5. **외부 감사 티켓의 오분류와 브라우저 검증의 한계**
   외부 SEO 감사 보고서는 `edge`, `be`, `data` 계층 이슈까지 프론트엔드 작업으로 몰아넣는 경우가 많습니다. 또한 브라우저 DevTools는 hydration 이후 DOM만 보여주기 때문에 실제 크롤러가 받는 원본 HTTP 상태 코드, 헤더(`Link`, `X-Robots-Tag`, `Retry-After`), 리다이렉트 체인, 초기 SSR HTML을 확인할 수 없습니다.

이 Skill은 기초 SEO 강의를 반복하지 않고 **4계층 책임 분계, 변경 전 9가지 연동 점검, 부서 간 결정 잠금 및 변경 절차, 외부 감사 4단계 검증 관문, 회귀 테스트가 포함된 무의존성 검증 스크립트**를 제공합니다.

---

## 핵심 거버넌스 모듈

1. **통일된 4계층 분류(`edge` / `be` / `fe` / `data`)**: 수정 전 출력 계층을 먼저 식별합니다. 다른 레포 책임은 기본적으로 협업 핸드오프로 작성하며, 긴급 임시 패치는 담당 계층·티켓·제거 조건을 명시한 경우에만 허용합니다.
2. **URL·Canonical·리다이렉트 정합성 프로토콜**: 변경 전 실제 색인 현황(GSC/`site:`)을 먼저 확인하고, 페이지당 단일 canonical(`canonical -> 200 -> self-canonical`, 정규화 후 문자 단위 일치)과 1홉 영구 리다이렉트(`301`/`308`, HSTS preload의 동일 호스트 HTTPS 승격은 예외)를 유지하며 9개 연동 영역(canonical, 리다이렉트, SPA 링크, `localStorage`, 백엔드 URL, 사이트맵, Gateway 프리픽스, `robots.txt`, 애널리틱스/E2E URL)을 함께 점검합니다.
3. **계층 간 크롤링·캐시·속도 제한 위험 관리**: `robots.txt`(`edge`)와 `noindex`(`fe`) 충돌, 렌더링용 JS/CSS 자산 차단, WAF 소프트-200 챌린지, 크롤러 `429` 제한, CDN 오류 캐싱/`Vary`, 사용자 입력 검색어 페이지의 `noindex` 기준을 점검합니다.
4. **배포 안전성과 HTTP 상태 코드 규율**: 세 가지 경우를 구분합니다. 확정된 부재 리소스(`404`/`410`, 공개 페이지의 잘못된 ID도 `404`, 빈 화면에 홈페이지나 미완성 메타를 넣지 않음), 방문자 본인의 미인증·권한 부족·속도 제한(`401`/`403`/`429`와 해당 헤더를 유지하고 `503`으로 바꾸지 않음), SSR 서비스 자체의 업스트림 장애(`408`/`5xx`/타임아웃 또는 내부 `401`/`403`/`429`)는 핵심 콘텐츠를 불러올 수 없을 때만 단기 **`503` + `Retry-After`**로 응답하고, 부가 모듈만 실패하면 해당 모듈 없이 `200`을 유지해 대량 색인 삭제를 방지합니다.
5. **의사결정 잠금·Supersede 절차·변경 출처 기록**: 잠긴 트레이드오프를 임의로 되돌리지 않고 공식 supersede 절차로 갱신하며, 크롤러가 보는 동작을 바꾸는 PR/MR에 요청자와 근거를 남깁니다.
6. **외부 감사 4단계 트리아지 및 4중 검증 관문**: 미병합 브랜치/MR 사전 확인, 계층화 샘플링(데이터 풍부 + 데이터 부족 + 무효 ID), 원본 HTTP/SSR 검증, `file:line @ commit` 형식의 코드 위치 검증(미확인 시 `unlocated`), 템플릿 결함과 데이터 커버리지(`M/N`) 분리를 강제합니다.

---

## 프로젝트 구조

```text
multi-layer-seo-governance/
├── SKILL.md                               # 핵심 크로스레이어 거버넌스 프로토콜
├── README.md                              # English
├── README.zh-TW.md                        # 繁體中文
├── README.zh-CN.md                        # 简体中文
├── README.ja.md                           # 日本語
├── README.ko.md                           # 한국어 (현재 문서)
├── README.es.md                           # Español
├── README.fr.md                           # Français
├── LICENSE                                # MIT License
├── references/
│   ├── ownership-map.template.md          # 4계층 오너십·결정 잠금·임시 패치 템플릿
│   └── audit-triage.md                    # 외부 SEO 감사 4단계 트리아지 워크플로
└── scripts/
    ├── check-seo-url.mjs                  # 무의존성 Node.js 18+ 크롤러 관점 검증 스크립트
    └── check-seo-url.test.mjs             # 내장 node:test 회귀 테스트 스위트
```

---

## 5분 빠른 도입

### 1. AI 도구 skills 디렉터리에 복사
- **Claude Code(프로젝트 단위)**: `.claude/skills/multi-layer-seo-governance/`
- **Claude Code(사용자 단위)**: `~/.claude/skills/multi-layer-seo-governance/`
- **기타 `SKILL.md` 지원 도구**: 해당 도구의 skills 디렉터리에 배치합니다.

> 저장소에 이미 프로젝트 전용 SEO Skill이 있다면 프로젝트 규칙이 우선하며, 이 Skill은 크로스레이어 거버넌스 보완 용도로 동작합니다.

### 2. 프로젝트 오너십 맵 작성
`references/ownership-map.template.md`를 저장소(예: `.claude/skills/seo/ownership-map.md`)에 복사해 계층별 담당자, 잠긴 결정, 임시 패치, 스테이징 검증 설정을 채웁니다.

### 3. 크롤러 관점에서 검증 실행

```bash
# 로컬 개발 서버 (비-200 URL 앞에 --expect 404 / --expect 503 지정)
node scripts/check-seo-url.mjs '/products/12345/' --expect 404 '/products/missing' --expect 503 '/search?bad=1'

# 바이패스 헤더가 필수인 스테이징 환경 + 프로덕션 canonical 오리진 검증
BASE_URL=https://staging.example.com \
ALLOWED_HOSTS='staging.example.com!bypass' \
DENY_HOSTS='www.example.com' \
CANONICAL_ORIGIN='https://www.example.com' \
BYPASS_HEADER_NAME='x-crawl-test-bypass' \
BYPASS_HEADER_VALUE="$BYPASS_KEY" \
EXPECT_INDEXABLE=1 \
node scripts/check-seo-url.mjs '/products/12345/'

# 내장 회귀 테스트 실행
node --test scripts/check-seo-url.test.mjs
```

`check-seo-url.mjs`(외부 의존성 없음, Node.js 18+) 자동 검증 항목:
- 리다이렉트 홉 수(추가 홉은 경고, `STRICT_REDIRECT_HOPS=1`이면 실패), 영구(`301`/`308`) vs 임시(`302`/`303`/`307`), 루프 보호, 리다이렉트 최종 URL의 canonical 일치 여부
- 최종 HTTP 상태 코드, TTFB(ms), 요청별 타임아웃(`AbortSignal.timeout`)
- `--expect 404` / `--expect 503` 기대 상태 검증(4xx 홈페이지 `og:url` 유출은 실패, 4xx의 `Organization`/`WebSite` JSON-LD와 `Retry-After` 없는 503은 경고)
- `<head>` 범위로 한정된 `<link rel="canonical">` 및 `<title>` 검증(`<body>` 내 인라인 SVG `<title>`이나 잘못된 canonical 무시), HTML vs HTTP `Link` 헤더 canonical 충돌, `CANONICAL_ORIGIN` 검증(canonical/`og:url`은 엄격 비교, JSON-LD `url`은 테스트/로컬 환경 오리진 유출만 탐지), canonical ↔ 리다이렉트 루프, 보조 시그널 `rel="next"` 자기 참조(참고: Google은 `rel="next"`를 더 이상 사용하지 않으며 타 검색 엔진용으로 유지)
- `<meta name="robots">`, `<meta name="googlebot">`, HTTP `X-Robots-Tag`의 정확한 지시어 파싱(`max-image-preview:none` 오탐 없이 `noindex`와 `none` 감지, `EXPECT_INDEXABLE=1` 시 오류 처리)
- 중복 meta description, 주석·`<template>` 제외 `H1` 개수, JSON-LD 구문 및 `"null"`/`"undefined"`/`"Invalid Date"`/미래 `dateModified` 경고
- 안전 가드레일: 기본 localhost만 허용, 바이패스 헤더는 `!bypass`/`REQUIRE_BYPASS_HOSTS` 호스트에만 전송(`DENY_HOSTS`에는 절대 미전송), `DENY_HOSTS` 프로덕션 차단(`ALLOW_PRODUCTION_SAMPLE=<n>`으로 승인된 소량 샘플만 예외, 최대 10개 URL·간격 항상 적용), 비로컬 환경에서 크롤러 UA 거부(직접 관리하는 스테이징은 `ALLOW_CRAWLER_UA_HOSTS`로 명시적 허용 가능), 비로컬 요청 간격 제한, `HONEYPOT_MARKER`·WAF 챌린지 헤더·예기치 않은 비로컬 `403`/`429` 발생 시 즉시 중단

---

## 라이선스

[MIT](./LICENSE)
