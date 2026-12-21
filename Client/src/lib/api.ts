// 상시 가동 중인 Cloudflare Worker 백엔드 주소
const API_BASE_URL = 'https://iot-glossary.smh13918957.workers.dev'

export type ApiOptions = { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown; token?: string; fallback: string }

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

// 실패하면 화면에 그대로 보여 줄 수 있는 한국어 메시지로 오류를 던진다.
export const requestApi = async (path: string, { method = 'GET', body, token, fallback }: ApiOptions): Promise<any> => {
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let response: Response
  try {
    response = await fetch(API_BASE_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.')
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(data.error || `${fallback} (${response.status})`, response.status)
  return data
}

export const getErrorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback
