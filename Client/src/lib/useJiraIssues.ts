import { useEffect, useRef, useState } from 'react'
import { requestApi } from './api'
import { findJiraKeys, type JiraIssue, type JiraIssues } from './document'

const RETRY_AFTER = 60_000

// 글에 적힌 Jira 이슈의 제목을 불러온다. 찾은 제목은 유지하고, 못 찾은 이슈는 로그인 상태가 바뀌거나 1분이 지나면 다시 묻는다.
export const useJiraIssues = (text: string, token: string) => {
  const [issues, setIssues] = useState<JiraIssues>({})
  const requests = useRef(new Map<string, { status: JiraIssue['status'] | 'pending'; token: string; at: number }>())

  useEffect(() => {
    const keys = findJiraKeys(text).filter(key => {
      const last = requests.current.get(key)
      if (!last) return true
      if (last.status === 'ok') return false
      return last.token !== token || (last.status !== 'pending' && Date.now() - last.at > RETRY_AFTER)
    }).slice(0, 40)

    keys.forEach(async key => {
      requests.current.set(key, { status: 'pending', token, at: Date.now() })
      let issue: JiraIssue
      try {
        const data = await requestApi('/api/jira/issues/' + encodeURIComponent(key), { token, fallback: 'Jira 이슈를 불러오지 못했습니다.' })
        const title = typeof data.summary === 'string' && data.summary.trim() ? data.summary.trim() : null
        issue = { title, status: title ? 'ok' : data.status || 'error' }
      } catch {
        issue = { title: null, status: 'error' }
      }
      // 그사이 로그인 상태가 바뀌어 다시 물었다면 늦게 온 이전 답은 버린다.
      if (requests.current.get(key)?.token !== token) return
      requests.current.set(key, { status: issue.status, token, at: Date.now() })
      setIssues(current => ({ ...current, [key]: issue }))
    })
  }, [text, token])

  return issues
}
