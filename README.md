# 무료 견적서 생성기 · 부가세·3.3% 원천징수 계산기

> 10만 원 AI 챌린지 — 트랙 2: **검색 유입형 무료 마이크로 웹툴**
> 1인 사업자·프리랜서가 검색으로 들어와 바로 쓰는 무료 웹툴. 지출 0원, 서버 없음, 100% 브라우저 로컬 실행.

배포 예정 주소(가칭 저장소 `jisu1989/invoice-vat-calc` 기준): **https://jisu1989.github.io/invoice-vat-calc/**

---

## 1. 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 앱 전체(마크업 + 인라인 CSS + SEO 메타/OG/JSON-LD). `calc-core.js`, `app.js`를 불러온다. |
| `calc-core.js` | 순수 계산 로직(부가세 순산·역산, 3.3% 원천징수 양방향, 견적 품목 합계, 날짜·포맷 유틸). 브라우저 `window.InvoiceCalc` / Node·QuickJS `module.exports` 겸용. |
| `app.js` | 탭 전환, 계산기 UI, 견적서 폼·미리보기·인쇄, `localStorage` 임시저장·초기화, 복사(클립보드 fallback). |
| `og-image.png` | Open Graph / Twitter 공유 이미지 1200×630 (`tests/og-source.html`을 렌더해 생성). |
| `robots.txt` | 전체 크롤링 허용 + 사이트맵 위치. |
| `sitemap.xml` | 단일 URL 사이트맵 (`lastmod 2026-12-23`). |
| `.nojekyll` | GitHub Pages의 Jekyll 처리 생략. |
| `tests/test_calc.py` | `calc-core.js` 단위 테스트 81건 (QuickJS로 실제 JS 실행, `app.js` 문법 파싱 포함). |
| `tests/test_ui.py` | Playwright Chromium E2E 92건 (계산·견적서·저장·복원·인쇄 PDF·딥링크·모바일 넘침·콘솔 오류 0건). |
| `tests/make_og_image.py`, `tests/og-source.html` | OG 이미지 재생성 스크립트·원본. |
| `tests/screenshots/` | E2E가 만든 스크린샷(데스크톱·모바일·인쇄)과 `quote-sample.pdf`(A4 1쪽 견적서 샘플). |

> `tests/` 폴더는 GitHub Pages로 그대로 올라가도 무방하지만, 검색 노출을 정리하려면 배포 시 빼도 된다(앱 동작과 무관).

---

## 2. 기능

### 탭 1 — 부가세 · 3.3% 실수령 간편 계산기
- **공급가액 → 합계**: 공급가액의 10%를 부가세로 더해 합계 계산.
- **합계 → 공급가액/VAT 역산**: 합계 ÷ 1.1(정수 연산 `round(합계 × 10 / 11)`)로 공급가액, 나머지를 부가세로.
- **프리랜서 3.3% 원천징수**: `세전 → 실수령`(소득세 3% + 지방소득세 0.3%) / `실수령 → 세전` 역산(정확히 일치하는 가장 작은 세전 금액, 오차 0원).
- **간이·일반과세 메모**: 2026년 기준 비교표(간이과세 기준 공급대가 1억 400만 원 미만, 납부면제 4,800만 원 미만, 납부세액 = 공급대가 × 업종별 부가가치율 15~40% × 10% 등)와 계산 예시.
- 원 단위 실시간 계산, 콤마 자동 포맷, 빠른 입력 칩(100만/300만/500만/1,000만), **결과 복사**(`navigator.clipboard` → 실패 시 `execCommand('copy')` fallback), 계산 기준·한계 안내.

### 탭 2 — 10초 무료 견적서 생성기
- 공급자/받는 분 정보(상호, 사업자번호, 대표자, 연락처, 주소), 견적번호·견적일·유효기간(일).
- 부가세 표시 방식: **별도(10% 추가) / 포함 / 없음(면세)**.
- 품목 행 추가·삭제(최대 100행, 수량 소수 입력 가능), 줄금액·공급가액·부가세·합계 자동 계산, 비고(입금 계좌·납기 등).
- 오른쪽 A4 비율 실시간 미리보기.
- `localStorage` 자동 임시저장(`invoice-vat-calc:draft:v1`) + **초기화** 버튼(확인 후 저장 데이터 삭제).
- **인쇄 / PDF 저장**: `@media print`에서 헤더·탭·입력 폼·푸터를 숨기고 **견적서만 A4(210mm) 레이아웃**으로 출력. 빈 품목 행·빈 자리표시 문구는 인쇄 시 자동 숨김. `thead` 반복 + 행 분할 방지(`break-inside: avoid`).

### 수익 연결(전환 CTA)
하단 “함께 보면 좋은 도구” 영역에만 과하지 않게 배치:
- 구독·고정지출 ‘새는 돈 방어’ 키트 → https://jisu1989.github.io/sub-shield-kit/ (무료 구독료 계산기), https://jisuoh.gumroad.com/l/sub-shield-kit (키트 $9)
- ProTech Dash → https://protech.one/

### 개인정보
- 외부 스크립트·폰트·이미지·API 호출 **없음**(모든 줄이 로컬 파일). E2E에서 외부 네트워크 요청 0건을 검증.
- 입력값은 브라우저 `localStorage`에만 저장되며 서버로 전송되지 않음.

---

## 3. GitHub Pages 배포 절차 (아직 실행하지 않음 — 지수님 확인 후)

기존 `jisu1989/sub-shield-kit` 레포는 건드리지 않고 **새 저장소**를 만든다.

### 방법 A — gh CLI
```bash
cd documents/challenge-100k/free-tools/invoice-vat-calc

# tests/ 제외가 필요하면 .gitignore에 `tests/`를 먼저 추가한다.
git init -b main
git add .
git commit -m "feat: 무료 견적서 생성기 & 부가세·3.3% 계산기 (GitHub Pages ready)"

# 새 공개 저장소 생성 + push
gh repo create jisu1989/invoice-vat-calc --public --source=. --remote=origin --push

# GitHub Pages 활성화 (main / root)
gh api -X POST repos/jisu1989/invoice-vat-calc/pages \
  -f "source[branch]=main" -f "source[path]=/"
```
1~2분 뒤 **https://jisu1989.github.io/invoice-vat-calc/** 가 열린다.

### 방법 B — 웹 UI
1. GitHub → New repository → 이름 `invoice-vat-calc`, Public 생성.
2. 이 폴더의 파일을 업로드(또는 위 git 명령 중 push까지).
3. Settings → Pages → Build and deployment → Source: **Deploy from a branch** → Branch: `main` / **/ (root)** → Save.

### 배포 후 확인
- https://jisu1989.github.io/invoice-vat-calc/ 열림, 두 탭·인쇄 동작.
- https://jisu1989.github.io/invoice-vat-calc/robots.txt , `/sitemap.xml`, `/og-image.png` 200 응답.
- Google Search Console → URL 검사 → 색인 요청 (선택).
- **저장소 이름을 다르게 쓰면** 다음 URL을 일괄 치환:
  `index.html`의 `canonical` · `og:url` · `og:image` · `twitter:image` · JSON-LD `url/@id` · `sitemap.xml` · `robots.txt` · `README.md`.

---

## 4. 기존 `sub-shield-kit` 랜딩과 서로 연결하는 방법 (추후, 별도 작업)

현재 `sub-shield-kit` 레포는 **수정하지 않았다**. 배포 주소가 정해지면 `jisu1989/sub-shield-kit`의 `index.html`에서 아래처럼 링크만 추가한다.

- `#calc` 결과 아래 또는 푸터에 한 줄 링크:
  ```html
  <a href="https://jisu1989.github.io/invoice-vat-calc/?utm_source=sub-shield-kit&amp;utm_medium=referral&amp;utm_campaign=free-tools">무료 견적서 생성기 · 부가세·3.3% 계산기 →</a>
  ```
- 유입 측정용 UTM: `?utm_source=sub-shield-kit&utm_medium=referral&utm_campaign=free-tools` (앱은 쿼리 문자열을 무시하므로 동작에 영향 없음).
- 반대 방향 링크는 이 페이지 하단 CTA에 이미 연결되어 있다: `sub-shield-kit` 랜딩(무료 계산기), Gumroad 상품, `protech.one`. 수정 시 `index.html`의 `#more` 섹션만 고치면 된다.

---

## 5. 테스트 실행

```bash
cd documents/challenge-100k/free-tools/invoice-vat-calc

# 1) 계산 로직 단위 테스트 (QuickJS)
pip install quickjs
python3 tests/test_calc.py
# → [calc-core.js 단위 테스트] PASS 81 / FAIL 0

# 2) 브라우저 E2E (Playwright Chromium)
pip install playwright pymupdf
python3 -m playwright install chromium
python3 tests/test_ui.py
# → [UI E2E 테스트] PASS 92 / FAIL 0
#   tests/screenshots/ 에 스크린샷·PDF 생성

# 3) OG 이미지 재생성(디자인 수정 시)
python3 tests/make_og_image.py
```

테스트가 검증하는 것: 부가세 순산·역산(무작위 400건 교차), 3.3% 원천징수 양방향(무작위 120건 역산 정확도·최소 세전), 견적 품목 합계·반올림, 날짜(윤년·연말), 팝업 차단 없음, 4개 모드 UI 결과, 복사 버튼, 품목 추가·삭제, 부가세 3모드, localStorage 저장·새로고침 복원·초기화, 인쇄 미디어에서 폼 숨김·견적서만 표시, A4 PDF 생성(1쪽), 데스크톱·태블릿(800px)·모바일(390px) 가로 넘침 0, 콘솔 오류 0, 외부 요청 0.

---

## 6. 계산 규칙과 한계 (정직하게)

- **반올림 기준**: 모든 금액은 원 단위 사사오입(0.5 올림). 부가세는 `round(공급가액 / 10)`, 역산은 `round(합계 × 10 / 11)` 후 `부가세 = 합계 − 공급가액`(합이 항상 입력값과 일치). 원천징수는 `소득세 = round(세전 × 3 / 100)`, `지방소득세 = round(소득세 / 10)`. 실제 원천징수·부가세 신고는 원 단위 절사 등 실무 기준이 다를 수 있어 **±1~2원 차이**가 가능하며, 참고용 계산기입니다(세무·법률 자문 아님).
- **프리랜서 3.3%**: 사업소득(인적용역) 소득세 3% + 지방소득세 0.3% 기준. 연말 종합소득세 정산·부가세 신고 의무는 소득 유형·사업자 형태에 따라 달라집니다.
- **간이·일반과세 메모**: 2026년 현행 부가가치세법(제61·63·69조, 시행령 제109·111조) 기준으로 정리. 세법 개정 시 `index.html`의 `#calc-memo`와 FAQ 문구를 갱신해야 합니다.
- **인쇄**: Chromium headless의 A4 PDF 출력(`tests/screenshots/quote-sample.pdf`)으로 검증했습니다. **실제 iOS Safari·안드로이드 Chrome·실물 프린터에서의 인쇄 미리보기와 여백은 미검증**입니다. iOS Safari는 공유 → 인쇄/PDF로 저장, 페이지 여백은 기본값 사용을 권장합니다.
- **localStorage**: 같은 브라우저·기기에서만 복원됩니다. 시크릿(비공개) 모드나 저장소가 차단된 환경에서는 “저장 불가”로 표시되고 계산·인쇄는 정상 동작합니다. 공용 PC에서는 초기화하세요.
- **품목이 매우 많을 때**: 100행까지 입력 가능하지만 인쇄 시 2쪽 이상으로 나뉠 수 있습니다. 표 헤더는 페이지마다 반복됩니다.
- **접근성**: 폼 라벨·`aria-label`, 탭 `aria-selected`, 결과 `aria-live` 적용. 별도 스크린리더 실기기 검증은 하지 않았습니다.
