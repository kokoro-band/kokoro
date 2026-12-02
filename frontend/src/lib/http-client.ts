import { isApiPath, resolveApiBaseUrl } from "./api-url"
import { currentSession, logout } from "./auth-session"

const defaultMessage = "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요."
const networkMessage =
  "서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요."
const configMessage =
  "서버 주소 설정을 확인해 주세요. HTTPS 주소 또는 같은 출처의 API 경로가 필요해요."
export const REQUEST_TIMEOUT_MS = 15_000
export const UPLOAD_TIMEOUT_MS = 60_000
const MAX_ERROR_MESSAGE_LENGTH = 200

const statusMessages: Record<number, string> = {
  401: "로그인이 필요한 요청입니다.",
  403: "이 작업을 할 수 있는 권한이 없어요.",
  404: "프로젝트를 찾지 못했어요.",
  408: "서버 응답이 늦어요. 잠시 후 다시 시도해 주세요.",
  429: "요청이 많아요. 잠시 후 다시 시도해 주세요.",
}

export class ApiError extends Error {
  readonly status: number | null
  readonly retryable: boolean

  constructor(
    message: string,
    status: number | null,
    retryable: boolean,
    cause?: unknown
  ) {
    super(message, { cause })
    this.name = "ApiError"
    this.status = status
    this.retryable = retryable
  }
}

/** A non-2xx answer with its parsed body (JSON, text, or undefined when empty). */
export class HttpStatusError extends Error {
  readonly status: number
  readonly data: unknown

  constructor(status: number, data: unknown) {
    super(`Request failed with status ${status}`)
    this.name = "HttpStatusError"
    this.status = status
    this.data = data
  }
}

function responseMessage(data: unknown) {
  if (!data || typeof data !== "object") return null
  const { detail, message } = data as { detail?: unknown; message?: unknown }
  const candidate = typeof detail === "string" ? detail : message
  return typeof candidate === "string" && candidate.trim()
    ? candidate.trim().slice(0, MAX_ERROR_MESSAGE_LENGTH)
    : null
}

export function normalizeApiError(error: unknown) {
  if (error instanceof ApiError) return error
  if (!(error instanceof HttpStatusError))
    return new ApiError(defaultMessage, null, false, error)

  const { status } = error
  const retryable = status === 408 || status === 429 || status >= 500
  const message =
    statusMessages[status] ??
    responseMessage(error.data) ??
    (status >= 500 ? defaultMessage : "요청을 마치지 못했어요.")
  return new ApiError(message, status, retryable, error)
}

const configuredBaseURL = resolveApiBaseUrl(
  import.meta.env.VITE_API_BASE_URL,
  import.meta.env.DEV,
  typeof window === "undefined" ? undefined : window.location.protocol
)

export type RequestConfig = {
  url: string
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  data?: unknown
  params?: Record<string, string | number | boolean>
  signal?: AbortSignal
  timeout?: number
}

/** Validates before any credential is attached so a request can never leave the configured API. */
function requestUrl(url: unknown, params: RequestConfig["params"]) {
  if (!configuredBaseURL || !isApiPath(url))
    throw new ApiError(configMessage, null, false)
  const base = configuredBaseURL === "/" ? "" : configuredBaseURL
  const query = params
    ? new URLSearchParams(
        Object.entries(params).map(([key, value]) => [key, String(value)])
      ).toString()
    : ""
  return `${base}${url}${query ? `?${query}` : ""}`
}

function parseBody(text: string) {
  if (!text) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

export function combineSignals(
  caller: AbortSignal,
  deadline: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  if (typeof AbortSignal.any === "function") {
    return { signal: AbortSignal.any([caller, deadline]), cleanup: () => {} }
  }
  const controller = new AbortController()
  const abortFrom = (source: AbortSignal) => () => {
    if (!controller.signal.aborted) controller.abort(source.reason)
  }
  const onCaller = abortFrom(caller)
  const onDeadline = abortFrom(deadline)
  if (caller.aborted) onCaller()
  else if (deadline.aborted) onDeadline()
  else {
    caller.addEventListener("abort", onCaller, { once: true })
    deadline.addEventListener("abort", onDeadline, { once: true })
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      caller.removeEventListener("abort", onCaller)
      deadline.removeEventListener("abort", onDeadline)
    },
  }
}

export async function request<T>({
  url,
  method = "GET",
  data,
  params,
  signal,
  timeout = REQUEST_TIMEOUT_MS,
}: RequestConfig) {
  const target = requestUrl(url, params)
  const session = currentSession()
  const headers = new Headers({ Accept: "application/json, text/plain, */*" })
  if (session) headers.set("Authorization", `Bearer ${session.token}`)
  let body: BodyInit | undefined
  // FormData keeps no Content-Type so the browser adds the multipart boundary.
  if (data instanceof FormData) body = data
  else if (data !== undefined) {
    body = JSON.stringify(data)
    headers.set("Content-Type", "application/json")
  }
  const deadline = AbortSignal.timeout(timeout)
  const combined = signal ? combineSignals(signal, deadline) : null

  let response: Response
  let text: string
  try {
    response = await fetch(target, {
      method,
      headers,
      body,
      signal: combined ? combined.signal : deadline,
    })
    text = response.status === 204 ? "" : await response.text()
  } catch (error) {
    // The caller cancelled: surface the abort itself, not a retryable network failure.
    if (signal?.aborted) throw error
    // Network failures and the deadline (TimeoutError), even mid-body, stay retryable.
    throw new ApiError(networkMessage, null, true, error)
  } finally {
    combined?.cleanup()
  }

  if (!response.ok) {
    if (response.status === 401 && url !== "/auth/login") {
      // A late 401 from an older session must not sign out a newer one.
      const active = currentSession()
      if (!active || active === session) logout()
    }
    throw normalizeApiError(
      new HttpStatusError(response.status, parseBody(text))
    )
  }

  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch (error) {
    throw new ApiError(
      "서버 응답을 읽지 못했어요.",
      response.status,
      false,
      error
    )
  }
}
