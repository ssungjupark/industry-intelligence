# 공식자료 자동 갱신

공개 Vercel 사이트는 비공개 GitHub 저장소 `ssungjupark/industry-intelligence`의 공식자료와 실적 데이터를 사용합니다. GitHub Actions `Refresh official data`의 실행 예정 시각은 매일 한국시간 오전 10시 17분입니다. GitHub의 예약 실행은 지연될 수 있습니다.

## 공개 사이트에 기업 등록

1. `config/company-onboarding.json` 배열에 기업과 공식 출처를 한 항목으로 등록합니다. `slug`는 주소와 문서 연결에 쓰이는 고유 식별자입니다. 표시명은 `name` 또는 `label`에서 수정합니다.
2. 로컬 본체에서 `pnpm onboard:check`를 실행합니다. 별도 공개 배포 체크아웃에서는 `node automation/company-onboarding.mjs`를 실행합니다. 산업, 소스 ID 소유권, 공식 HTTPS 주소와 규칙을 검증합니다.
3. 공개 저장소의 `config/company-onboarding.json`을 커밋하면 Vercel이 기업 페이지를 표시하고, GitHub Actions가 공식자료 수집을 시작합니다. 최근 자료가 아직 수집되지 않은 기업에는 수집 대기 상태가 표시됩니다. 신규 등록은 공개 카탈로그에 반영되며 Supabase에는 별도 적용이 필요합니다.

기업 항목에는 `slug`, `name`, `ticker`, `country`, `industries`, `sources`가 필요합니다. 공식 소스에는 `id`, `issuer`, `adapter`, `allowedHosts`, `discoveryUrls`, `rules`를 넣습니다. `html_links`, `rss`, `sec_filings`, `sec_submissions`, `xml_list`를 사용할 수 있습니다. 날짜와 주소가 확인된 문서는 `sources[].documents`에 등록하면 본문 수집 전 상태로 바로 보입니다. 고정 자료실 링크만 제공하는 소스는 `config.discoveryMode`를 `references`로 설정합니다. 기본 점검 방식은 순환이며, `cadence`를 `daily`로 지정할 수 있습니다.

SEC 실적을 제공하는 비미국 기업은 같은 항목에 선택적으로 `sec.cik`(10자리 문자열) 또는 `sec.ticker`(SEC 종목코드)를 넣습니다. 미국 기업은 기본으로 회사 종목코드를 조회합니다. SEC에서 호환되는 수치를 확인할 수 없는 기업의 실적 그래프에는 검증된 IR 수치가 필요합니다.

## 기업 실적

같은 작업에서 `config/sec-performance-sources.json`에 등록된 SEC 발행사의 Company Facts를 확인합니다. 새 비교 기간과 확인된 수치 변경을 `config/sec-company-performance.json`에 기록합니다. 같은 수치가 최신 공시에 다시 실려도 기존 출처를 유지합니다. 수집이 실패하거나 새 공시에 이미 확인된 지표가 빠져 있으면 해당 기간의 기존 기록을 유지합니다.

신규 기업 실적은 기존에 검토한 IR 자료와 집계 기준이 맞을 때 함께 표시합니다. SEC에 비교 가능한 수치가 없는 기업은 확보한 공식 IR 실적을 사용합니다. 변경된 데이터만 GitHub에 올라가며 Vercel Git 연동으로 배포합니다. Actions 실행 요약에서 실적 변경, 유지, 수치 없음, 수집 오류 건수를 확인할 수 있습니다.

`node automation/sec-company-performance.mjs --dry-run`으로 공개 공시를 확인할 수 있습니다. 입력 및 출력 실적 파일은 그대로 유지됩니다.

## 공식자료

79개 등록 소스 가운데 동적 HTML/RSS 탐색이 가능한 63개를 12개씩 순환 점검합니다. 각 실행은 새 자료 또는 다운로드에 실패했던 자료를 합쳐 최대 12건, 소스별 최대 2건만 다운로드합니다. 공식 HTTPS 도메인 허용 목록, 15MB 응답 제한, PDF 120페이지 제한, 문서별 안정 ID, URL 중복 제거를 적용합니다. 기존 본문과 분석 그래프를 덮어쓰지 않습니다. 16개 `references` 소스는 새 자료를 자동 탐색할 수 없어 수동 검토 대상입니다.

발견된 링크는 `discovered`로 기록합니다. 본문을 받으면 `downloaded_at`, 파싱하면 `parsed_at`을 기록합니다. 실패한 다운로드는 다음 소스 점검 시 다시 시도합니다. AI 호출, 번역, Claim/Metric/Event/Signal 생성, Supabase 기록은 이 작업에 포함되지 않습니다. `data/analysis.json`은 읽기 전용으로 보존합니다.

새 자료나 재시도 성공이 있을 때만 데이터 파일을 GitHub에 커밋하고 Vercel Git 연동으로 재배포합니다. 변경이 없는 실행은 배포하지 않습니다. GitHub Actions에서 수동 실행도 가능합니다. 실행 로그의 `checked`, `failed`, `discovered`, `downloaded`, `parsed`를 확인합니다.

공개 사이트 생성은 `node scripts/prepare-vercel.mjs`; 수집기 검증은 공개 폴더에서 `node --test automation/refresh-official.test.mjs`, 읽기 전용 실자료 점검은 `node automation/refresh-official.mjs --dry-run --batch=12 --max-new=3`으로 실행합니다. `prepare-vercel`은 오래된 로컬 스냅샷을 다시 생성하므로, 이후 수동 코드 배포에서는 GitHub의 최신 `data/*.json`을 기준으로 병합해야 합니다.

2026-11-03 로컬 실자료 점검: 첫 12개 소스 중 8개 탐색 성공, 4개 IR/뉴스룸은 HTTP 403. 읽기 전용 실행에서 새 공식 링크 2건과 기존 미파싱 자료 1건의 본문 다운로드·파싱 성공. 403 소스는 우회하지 않고 실패 상태로 남겼습니다.

2026-11-03 GitHub 수동 실행 3회 모두 성공했습니다. 마지막 데이터 커밋 `e9d9a8d4aca006243b6927346d0769b07315fcf8`은 732개 공식 링크와 249개 파싱 원문을 저장했습니다. 잘못 분류된 XBRL 부속파일 2건을 제거하고 PDF/URL 제목을 교정했습니다. Vercel은 자동 데이터 커밋과 최종 화면 커밋 `6829d87d7a0bcede4ae5a58d0c21117e076f5b82`을 모두 Production/Ready로 배포했습니다. 공개 반도체 페이지에 새 NVIDIA/Micron 공식 발표와 `공식자료 기준 2026-11-03`이 보이고, 새 NVIDIA 문서 원문 화면도 열리는 것을 확인했습니다. 첫 배치의 4개 탐색 소스는 여전히 HTTP 403이며 자동 본문 확보를 보장하지 않습니다.
