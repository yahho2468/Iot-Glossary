export type DocumentTemplate = { id: string; label: string; description: string; content: string }

// {{오늘}}은 문서에 넣는 순간의 날짜로 바뀐다.
export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'basic',
    label: '기본 문서',
    description: '무엇이든 정리할 때 쓰는 짧은 틀',
    content: `## 요약

한두 문장으로 핵심만 적습니다.

## 내용

-${' '}

## 관련 문서와 이슈

- [[문서 제목]]
`,
  },
  {
    id: 'iot-term',
    label: '용어 정리',
    description: '기술 용어의 뜻, 원리, 비교, 쓰임',
    content: `## 한 줄 정의

처음 듣는 사람도 이해할 수 있게 한 문장으로 적습니다.

## 왜 필요한가

이 기술이 없을 때 생기는 문제를 적습니다.

## 동작 원리

1.${' '}

## 비슷한 기술과 비교

| 항목 | 이 기술 | 비교 대상 |
| --- | --- | --- |
| 통신 거리 |  |  |
| 전력 소모 |  |  |
| 데이터 속도 |  |  |

## 우리 프로젝트에서는

어디에 쓰는지, 왜 골랐는지 적습니다.

## 관련 용어

- [[문서 제목]]
`,
  },
  {
    id: 'project',
    label: '프로젝트 기획',
    description: '문제, 목표, 범위, 일정, 위험',
    content: `- 작성일: {{오늘}}
- 담당자:${' '}
- Jira 이슈:${' '}

## 해결하려는 문제

누가 어떤 상황에서 무엇 때문에 불편한지 적습니다.

## 목표

끝났다고 판단할 수 있는 기준으로 적습니다.

- [ ]${' '}

## 범위

### 하는 것

-${' '}

### 하지 않는 것

-${' '}

## 일정

| 단계 | 할 일 | 담당 | 완료 예정 |
| --- | --- | --- | --- |
| 설계 |  |  |  |
| 구현 |  |  |  |
| 시험 |  |  |  |

## 위험과 대응

-${' '}
`,
  },
  {
    id: 'meeting',
    label: '회의록',
    description: '결정 사항과 할 일이 먼저 보이는 기록',
    content: `- 일시: {{오늘}}
- 참석자:${' '}

## 결정 사항

-${' '}

## 할 일

- [ ] 할 일 · 담당자 · 기한

## 논의 내용

### 안건 1

-${' '}

## 다음 회의

- 일시:${' '}
- 안건:${' '}
`,
  },
  {
    id: 'troubleshooting',
    label: '문제 해결',
    description: '증상부터 원인, 해결, 재발 방지까지',
    content: `- 발생일: {{오늘}}
- Jira 이슈:${' '}

## 증상

무엇이 어떻게 잘못됐는지, 오류 메시지는 그대로 적습니다.

## 환경

| 항목 | 값 |
| --- | --- |
| 보드 / 칩 |  |
| 펌웨어 버전 |  |
| SDK 버전 |  |

## 다시 일으키는 방법

1.${' '}

## 원인

## 해결 방법

1.${' '}

## 확인한 결과

- [ ] 같은 조건에서 다시 시험

## 다시 생기지 않게 하려면

-${' '}
`,
  },
  {
    id: 'device',
    label: '장비 / 센서',
    description: '사양, 연결 방법, 설정값, 주의할 점',
    content: `## 개요

무엇을 하는 장비인지 적습니다.

## 사양

| 항목 | 값 |
| --- | --- |
| 모델명 |  |
| 통신 방식 |  |
| 동작 전압 |  |
| 측정 범위 |  |

## 연결 방법

| 장비 핀 | 보드 핀 | 설명 |
| --- | --- | --- |
|  |  |  |

## 설정값

-${' '}

## 주의할 점

-${' '}

## 자료

- 데이터시트:${' '}
`,
  },
  { id: 'blank', label: '빈 문서', description: '틀 없이 바로 시작', content: '' },
]

export const fillTemplate = (template: DocumentTemplate) => {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date())
  return template.content.replaceAll('{{오늘}}', today)
}
