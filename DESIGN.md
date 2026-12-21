---
name: IoT Glossary
description: 팀이 용어를 찾고 읽고 바로 고치는, 흰 바탕의 조용한 문서 도구
colors:
  page: "#ffffff"
  rail: "#f6f7f9"
  raised: "#ffffff"
  hover: "#eceff3"
  line: "#e4e7ec"
  field: "#d0d5dd"
  ink: "#1f2430"
  soft: "#475467"
  muted: "#5f697d"
  accent: "#2563eb"
  accent-soft: "#e5edff"
  accent-ink: "#1d4fd7"
  accent-fill: "#2563eb"
  accent-fill-hover: "#1d4fd7"
  danger: "#b42318"
  danger-soft: "#fef0ee"
  danger-fill: "#c4281b"
  danger-fill-hover: "#a51e14"
  success: "#067647"
  white: "#ffffff"
  code-comment: "#667085"
  code-string: "#067647"
  code-number: "#a15c07"
  code-keyword: "#1d4fd7"
  dark-page: "#16181d"
  dark-rail: "#1c1f25"
  dark-raised: "#22262e"
  dark-hover: "#2c313b"
  dark-line: "#30353f"
  dark-field: "#4b5361"
  dark-ink: "#e8ebf1"
  dark-soft: "#c8ced9"
  dark-muted: "#a0a9b8"
  dark-accent: "#85abff"
  dark-accent-soft: "#23345c"
  dark-accent-ink: "#b2cbff"
  dark-accent-fill: "#2563eb"
  dark-accent-fill-hover: "#2f6cf0"
  dark-danger: "#ff9b8f"
  dark-danger-soft: "#472421"
  dark-danger-fill: "#c4281b"
  dark-danger-fill-hover: "#d6382a"
  dark-success: "#6ce0a6"
  dark-code-comment: "#a0a9b8"
  dark-code-string: "#86dfb0"
  dark-code-number: "#f3c063"
  dark-code-keyword: "#9dbcff"
typography:
  display:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "2.375rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  headline:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: "2.25rem"
    letterSpacing: "-0.025em"
  title:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: "1.75rem"
  prose-h1:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.35
  prose-h2:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.35
  prose-h3:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.35
  prose:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.75
  body:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
  control:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: "1.25rem"
  label:
    fontFamily: '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: "1rem"
  code:
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Gothic A1", "Malgun Gothic", monospace'
    fontSize: "0.84375rem"
    fontWeight: 400
    lineHeight: 1.7
rounded:
  DEFAULT: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  "1": "4px"
  "1.5": "6px"
  "2": "8px"
  "2.5": "10px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "8": "32px"
  "10": "40px"
  "16": "64px"
components:
  button-primary:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.white}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.accent-fill-hover}"
  button-outline:
    backgroundColor: "{colors.page}"
    textColor: "{colors.soft}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  button-outline-hover:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.ink}"
  button-ghost:
    textColor: "{colors.soft}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  button-ghost-hover:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.ink}"
  button-danger:
    backgroundColor: "{colors.danger-fill}"
    textColor: "{colors.white}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  button-danger-hover:
    backgroundColor: "{colors.danger-fill-hover}"
  button-danger-ghost:
    textColor: "{colors.danger}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  button-danger-ghost-hover:
    backgroundColor: "{colors.danger-soft}"
  icon-button:
    textColor: "{colors.soft}"
    rounded: "{rounded.lg}"
    size: "36px"
  icon-button-hover:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.ink}"
  field:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
    height: "40px"
  chip-selected:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  chip-choice:
    textColor: "{colors.soft}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  chip-choice-hover:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.ink}"
  nav-row:
    textColor: "{colors.soft}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
    height: "36px"
  nav-row-hover:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.ink}"
  nav-row-active:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.control}"
  document-row:
    textColor: "{colors.ink}"
    padding: "12px 8px"
  document-row-hover:
    backgroundColor: "{colors.rail}"
  popover:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "6px"
  dialog:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
  category-dot:
    rounded: "{rounded.full}"
    size: "8px"
---

# Design System: IoT Glossary

## Overview

**Creative North Star: "조용한 흰 문서 도구"**

흰 바탕에 문서가 놓이고, 메뉴와 버튼은 그 주변에서 조용히 제자리를 지킨다. 새롭게 보이기보다 이미 아는 문서 도구처럼 예상대로 움직이는 쪽을 택했다. 꾸미는 대신 정렬, 대비, 속도로 믿음을 준다.

화면은 옅은 회색 옆 메뉴, 흰 본문, 얇은 구분선으로 나뉜다. 파란색은 누를 것과 지금 고른 것을 알리고, 카테고리 색은 작은 점으로만 나타난다. 다크 모드는 같은 색 이름에 다른 값을 넣은 것이라 구조는 바뀌지 않는다.

**Key Characteristics:**

- 흰 본문과 옅은 회색 옆 메뉴
- 파란색 하나로 동작, 링크, 선택을 표시
- 목록은 카드 대신 얇은 구분선으로 나눔
- 한글이 잘 읽히는 Gothic A1 한 가지 글꼴
- 같은 굵기의 선 아이콘 한 벌
- 터치 기기에서는 44px 버튼과 16px 입력 글자

## Colors

차가운 회색과 파란색 하나로 이루어진 절제된 색이다. 라이트와 다크 값은 `Client/src/index.css`의 변수에서 정하고, 컴포넌트는 `bg-page`, `text-muted` 같은 이름으로 쓴다. 위 토큰에서 `dark-`가 붙은 값은 다크 모드에서 같은 이름의 변수에 들어가는 값이다.

### Primary

- **동작 파랑 채움** (`accent-fill`, #2563eb): 주 버튼, 켜진 스위치, 체크박스. 올리면 `accent-fill-hover`(#1d4fd7)로 바뀐다.
- **링크 파랑** (`accent`, #2563eb): 본문 링크, 글자 버튼, 초점 테두리, 그래프에서 현재 문서의 테두리. 다크 모드에서는 밝은 #85abff다.
- **선택 바탕과 글자** (`accent-soft` #e5edff, `accent-ink` #1d4fd7): 현재 메뉴, 적용된 필터, 고른 태그와 템플릿. 둘은 항상 함께 쓴다.

### Neutral

- **페이지** (`page`, #ffffff): 본문과 입력 칸의 바탕.
- **레일** (`rail`, #f6f7f9): 옆 메뉴, 그래프, 코드 블록, 표 머리, 문서 목록에서 마우스를 올린 줄.
- **떠 있는 면** (`raised`, #ffffff): 대화상자, 펼침 메뉴, 알림. 라이트에서는 페이지와 같고, 다크에서는 더 밝다(#22262e).
- **올림 회색** (`hover`, #eceff3): 버튼과 메뉴에 마우스를 올렸을 때, 본문 속 짧은 코드의 바탕.
- **구분선** (`line`, #e4e7ec): 영역과 목록을 나누는 선.
- **입력 테두리** (`field`, #d0d5dd): 입력 칸, 테두리 버튼, 인용문 선, 그래프 연결선.
- **잉크** (`ink`, #1f2430): 제목과 본문.
- **부드러운 글자** (`soft`, #475467): 버튼, 메뉴, 안내 문장.
- **보조 글자** (`muted`, #5f697d): 날짜, 태그, 개수, 입력 예시.

### 상태와 코드

- **위험** (`danger` #b42318, `danger-soft` #fef0ee, `danger-fill` #c4281b): 삭제와 오류.
- **성공** (`success`, #067647): 성공 알림의 아이콘.
- **코드 색** (`code-comment`, `code-string`, `code-number`, `code-keyword`): 코드 블록의 구문 표시에만 쓴다.

### 카테고리 색

토큰이 아니라 `Client/src/lib/document.ts`가 카테고리 이름으로 계산한다. 형식은 `hsl(색조, 65%, 56%)`, 색조는 217, 24, 160, 280, 45, 335, 190, 95, 0, 250의 10가지이고, 이미 쓴 색조면 다음 것으로 넘어간다. 10개를 넘는 카테고리는 계산한 사이 색을 받는다. 카테고리가 없으면 회색(#8a94a6)이다. 라이트와 다크에서 같은 색을 쓴다.

### Named Rules

**The 파란색은 동작만 Rule.** 파란색은 누를 것, 링크, 선택, 초점에만 쓴다. 장식이나 단순 강조에는 쓰지 않는다.

**The 카테고리는 점으로 Rule.** 카테고리 색은 8px 점과 그래프의 원에만 쓴다. 글자색이나 바탕색으로 쓰지 않는다.

## Typography

**Display / Body Font:** Gothic A1 (없으면 Malgun Gothic, Apple SD Gothic Neo, sans-serif)
**Label-Mono Font:** ui-monospace, SFMono-Regular, Menlo, Consolas (한글은 Gothic A1)

제목과 본문이 같은 글꼴을 쓰고, 크기와 굵기로만 층을 나눈다. 불러오는 굵기는 400, 600, 700, 800이다.

### Hierarchy

- **Display** (800, 2.375rem, 줄 높이 1.25, 자간 -0.025em): 홈 제목과 문서 제목. 640px 미만에서 문서 제목은 1.75rem, 홈 제목은 1.875rem.
- **Headline** (800, 1.875rem, 자간 -0.025em): 목록과 관리자 페이지 제목. 640px 미만에서는 1.5rem.
- **Title** (700, 1.125rem): 대화상자 제목과 홈의 구역 제목. 옆 단의 "연결된 문서"는 0.9375rem.
- **본문 제목** (700, 줄 높이 1.35): h1 1.75rem, h2 1.375rem, h3 1.125rem, h4부터 1rem.
- **본문** (400, 1rem, 줄 높이 1.75): 문서를 읽는 글. 읽기 단의 폭은 넓은 화면에서 약 720px이다.
- **Body** (400, 0.9375rem, 줄 높이 1.6): 화면의 기본 글자.
- **Control** (600, 0.875rem): 버튼과 입력 이름. 메뉴와 입력 칸은 같은 크기에 400을 쓴다.
- **Label** (600, 0.75rem): 옆 메뉴의 묶음 이름과 선택된 칩. 개수와 날짜 같은 보조 정보는 400을 쓴다.
- **Code** (400, 0.84375rem, 줄 높이 1.7): 코드 블록.

### Named Rules

**The 단어는 통째로 Rule.** 한국어 단어를 줄 끝에서 쪼개지 않는다(`word-break: keep-all`). 긴 주소만 중간에서 끊는다(`overflow-wrap: anywhere`).

날짜, 개수처럼 세로로 비교하는 숫자는 폭이 같은 숫자(`tabular-nums`)로 쓴다.

## Layout

화면은 왼쪽 메뉴(250px), 위 막대(62px), 스크롤되는 본문으로 나뉜다. 위 막대에는 뒤로·앞으로, 문서 찾기(최대 420px), 맨 오른쪽 "새 문서" 버튼이 있다.

- **폭:** 홈 1000px, 목록 1100px, 관리자 900px, 문서 820px. 1280px부터 문서는 1150px로 넓어지고 오른쪽에 그래프와 연결된 문서 단(310px, 간격 56px)이 붙는다. 그보다 좁으면 이 단이 본문 아래로 내려간다.
- **옆 여백:** 휴대폰 16px, 640px부터 32px. 아래 여백은 64px.
- **화면 폭 기준:** 640px, 768px, 1024px, 1280px. 1024px 미만에서는 왼쪽 메뉴가 서랍(290px, 최대 85vw)으로 바뀐다.
- **목록:** 768px부터 제목, 카테고리와 태그(최대 220px), 날짜(110px) 세 칸이고, 그 아래에서는 한 칸으로 쌓인다.
- **간격:** 칩 사이 6px, 버튼 사이 8px, 양식 항목 사이 16–20px, 큰 구역 사이 40px.

**The 손가락 크기 Rule.** 터치 기기와 767px 이하 화면에서 버튼은 가로세로 44px 이상, 입력 글자는 16px 이상으로 한다.

## Elevation & Depth

기본은 평평하다. 영역은 그림자 대신 구분선과 `page`, `rail`의 바탕 차이로 나눈다. 다크 모드에서는 떠 있는 면일수록 밝다.

### Shadow Vocabulary

- **popover** (`0 8px 24px -6px rgb(var(--shadow) / 0.18), 0 2px 6px -2px rgb(var(--shadow) / 0.1)`): 검색 결과, 필터, 편집기 메뉴, 그래프 미리보기, 알림.
- **dialog** (`0 24px 60px -16px rgb(var(--shadow) / 0.35)`): 대화상자. 뒤 화면은 `rgb(10 14 22 / 0.5)`로 덮는다.

**The 뜬 것만 그림자 Rule.** 그림자는 본문 위에 떠 있는 것에만 쓴다. 떠 있는 면에는 1px 구분선도 함께 둔다.

움직임은 짧다. 대화상자는 180ms 동안 8px 올라오며 나타나고, 서랍은 220ms 동안 왼쪽에서 들어온다(`cubic-bezier(0.16, 1, 0.3, 1)`). 움직임 줄이기를 켠 기기에서는 둘 다 움직이지 않는다.

## Shapes

누르는 것과 입력하는 것은 8px(`lg`), 떠 있는 면과 테두리 상자는 12px(`xl`)로 둥글린다. 6px(`md`)은 코드 언어 선택 칸, 4px은 본문 속 짧은 코드에 쓴다. 완전한 원은 카테고리 점, 스위치, 그래프의 원뿐이다.

테두리는 1px 실선이다. 아이콘은 24px 격자에 1.8 굵기의 둥근 선으로 그리고 보통 18px로 보여 준다(`Client/src/components/ui.tsx`의 `Icon`).

## Components

### Buttons

작고 단단하며, 색으로 중요도를 나눈다. 높이 36px, 좌우 여백 12px, 8px 모서리, 아이콘과 글자 간격 6px이다.

- **Primary:** 파란 채움에 흰 글자. "새 문서", "저장"처럼 그 영역의 주된 동작.
- **Outline:** 입력 테두리와 흰 바탕. 기본값이며 "수정", "취소" 등에 쓴다.
- **Ghost:** 바탕 없음. "변경 이력"과 편집 도구.
- **Danger / Danger Ghost:** 빨간 채움은 되돌릴 수 없는 삭제의 마지막 확인, 빨간 글자는 그 확인을 여는 버튼.
- **아이콘 버튼:** 36px 정사각형. 이름을 `aria-label`과 `title`에 넣는다.
- **상태:** 올리면 바탕색이 바뀐다. 키보드 초점은 2px 파란 테두리(간격 2px). 못 쓰는 버튼은 투명도 50%, 아이콘 버튼은 35%.

### Chips

높이 32px, 좌우 여백 10px, 8px 모서리의 작은 버튼이다.

- **선택됨:** `accent-soft` 바탕에 `accent-ink` 글자, 오른쪽에 닫기 아이콘. 누르면 빠진다.
- **고를 것:** `line` 테두리에 `soft` 글자. 카테고리에는 점을 붙인다.

### Cards / Containers

문서 목록에는 카드를 쓰지 않는다. 테두리 상자(12px 모서리, `line` 테두리, 그림자 없음)는 빈 상태, 오류, 작은 그래프에만 쓴다.

### Document Row

문서 목록의 기본 단위다. 굵은 제목(600) 아래에 회색 미리보기 한 줄, 옆에 카테고리 점과 이름, 태그, 날짜가 온다. 줄 전체가 버튼이고 아래에 구분선이 있다. 전체 목록에서는 올린 줄의 바탕이 `rail`로, 홈과 연결된 문서에서는 제목이 `accent`로 바뀐다.

### Inputs / Fields

입력 칸은 `.field` 하나를 함께 쓴다. 문서 제목과 본문 편집 칸, 코드 언어 선택 칸만 따로 만든다. 높이 40px, `field` 테두리, 8px 모서리, 여백 8px 12px이다.

- **초점:** 테두리가 `accent`로 바뀌고 25% 파란 테두리 2px이 둘린다.
- **이름:** 양식에서는 칸 위에 0.875rem, 600으로 적는다.
- **안내와 오류:** `Notice`를 쓴다. 오류는 `danger-soft` 바탕에 `danger` 글자, 안내는 `rail` 바탕에 `soft` 글자.

### Navigation

옆 메뉴 줄은 높이 36px, 여백 6px 12px이다. 평소에는 `soft` 글자, 올리면 `hover` 바탕, 현재 위치는 `accent-soft` 바탕에 `accent-ink` 600 글자다. 카테고리 줄은 아이콘 자리에 점, 오른쪽 끝에 문서 수를 둔다. 관리자 페이지의 항목 전환은 글자 아래 2px 파란 선으로 표시한다.

### Dialogs / Popovers

둘 다 `raised` 바탕, `line` 테두리, 12px 모서리다. 대화상자는 제목과 닫기 버튼, 스크롤되는 내용, 구분선 아래 오른쪽 정렬 버튼 순서다. 펼침 메뉴는 안쪽 여백 6px에 8px 모서리의 항목을 담고, 필터 메뉴는 휴대폰에서 화면 아래에 붙는다.

### Document Graph

`rail` 바탕에 카테고리 색 원과 1.5px 연결선을 그린다. 현재 문서는 4px `accent` 테두리로 표시한다. 문서 이름은 600 굵기이고 배경색 테두리를 둘러 선 위에서도 읽힌다. 작은 그래프(높이 290px)에는 크게 보기 버튼이 있다.

### Document Prose

읽기 화면, 미리보기, 템플릿 보기가 `.prose` 하나를 쓴다. 링크는 `accent` 글자에 옅은 밑줄이고 올리면 밑줄이 진해진다. 코드 블록은 `rail` 바탕, `line` 테두리, 8px 모서리다. 넓은 표와 긴 코드는 그 안에서만 가로로 스크롤된다.

## Do's and Don'ts

### Do:

- **Do** 색을 `page`, `soft`, `accent` 같은 이름으로 쓰고, 새 색은 라이트와 다크 값을 함께 정한다.
- **Do** 버튼, 아이콘, 점, 안내, 대화상자는 `Client/src/components/ui.tsx`의 것을 쓴다.
- **Do** 문서 목록은 `line` 구분선으로 나눈 줄로 만든다.
- **Do** 터치 기기에서 버튼 44px, 입력 글자 16px을 지킨다.
- **Do** 빈 화면에는 다음에 할 일을 문장이나 버튼으로 알려 준다.

### Don't:

- **Don't** 파란색을 장식에 쓰지 않는다.
- **Don't** 카테고리 색을 글자나 넓은 바탕에 쓰지 않는다.
- **Don't** 본문에 붙어 있는 상자나 목록에 그림자를 넣지 않는다.
- **Don't** 글꼴을 더하거나 불러오지 않는 굵기(500 등)를 쓰지 않는다.
- **Don't** 아이콘 자리에 이모지나 다른 아이콘 묶음을 쓰지 않는다.
