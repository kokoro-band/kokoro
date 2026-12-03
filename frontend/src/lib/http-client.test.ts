import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import {
  ApiError,
  HttpStatusError,
  normalizeApiError,
  REQUEST_TIMEOUT_MS,
  request,
  UPLOAD_TIMEOUT_MS,
} from "./http-client"

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function stubFetch(implementation: (init: RequestInit) => Promise<Response>) {
  const fetch = vi.fn((_input: string, init: RequestInit) =>
    implementation(init)
  )
  vi.stubGlobal("fetch", fetch)
  return fetch
}

/** Settles only when the request's signal aborts, like a stalled server. */
function hang(init: RequestInit) {
  return new Promise<Response>((_resolve, reject) => {
    const signal = init.signal!
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    })
  })
}

describe("normalizeApiError", () => {
  it("marks network failures as retryable", async () => {
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")))

    const error = await request({ url: "/projects" }).catch(
      (caught: unknown) => caught
    )

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: null, retryable: true })
    expect((error as ApiError).message).toContain("연결")
  })

  it("does not retry a 404", () => {
    const error = normalizeApiError(new HttpStatusError(404, undefined))

    expect(error.status).toBe(404)
    expect(error.retryable).toBe(false)
    expect(error.message).toBe("프로젝트를 찾지 못했어요.")
  })

  it("uses bounded server details for other client errors", () => {
    const error = normalizeApiError(
      new HttpStatusError(422, {
        detail: `프로젝트 이름을 확인해 주세요.${"x".repeat(300)}`,
      })
    )

    expect(error.message).toHaveLength(200)
    expect(error.message).toMatch(/^프로젝트 이름을 확인해 주세요\./)
    expect(error.retryable).toBe(false)
  })

  it("marks temporary server failures as retryable", () => {
    expect(
      normalizeApiError(new HttpStatusError(503, undefined)).retryable
    ).toBe(true)
  })
})

describe("responses", () => {
  it("reads server details from a JSON error body", async () => {
    stubFetch(async () =>
      Response.json({ detail: "이름이 너무 길어요." }, { status: 422 })
    )

    await expect(request({ url: "/projects" })).rejects.toMatchObject({
      status: 422,
      retryable: false,
      message: "이름이 너무 길어요.",
    })
  })

  it("falls back to the status message for a non-JSON error body", async () => {
    stubFetch(
      async () => new Response("<html>Bad gateway</html>", { status: 502 })
    )

    await expect(request({ url: "/projects" })).rejects.toMatchObject({
      status: 502,
      retryable: true,
    })
  })

  it("returns undefined for 204 No Content", async () => {
    stubFetch(async () => new Response(null, { status: 204 }))

    await expect(
      request({ url: "/projects/p-1", method: "DELETE" })
    ).resolves.toBeUndefined()
  })

  it("rejects an invalid JSON success body without retrying", async () => {
    stubFetch(async () => new Response("{not json", { status: 200 }))

    await expect(request({ url: "/projects" })).rejects.toMatchObject({
      status: 200,
      retryable: false,
    })
  })

  it("sends JSON bodies and leaves FormData content type to the browser", async () => {
    const fetch = stubFetch(async () => Response.json({ ok: true }))
    const form = new FormData()
    form.append("file", new Blob(["x"]), "plan.png")

    await request({ url: "/projects", method: "POST", data: { name: "방" } })
    await request({ url: "/projects/p-1/plan", method: "POST", data: form })

    const [json, upload] = fetch.mock.calls.map(([, init]) => init)
    expect(json.body).toBe(JSON.stringify({ name: "방" }))
    expect(new Headers(json.headers).get("Content-Type")).toBe(
      "application/json"
    )
    expect(upload.body).toBe(form)
    expect(new Headers(upload.headers).has("Content-Type")).toBe(false)
  })
})

describe("request timeouts and cancellation", () => {
  it("uses a finite default and a longer upload timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout")
    stubFetch(async () => Response.json({}))

    await request({ url: "/projects" })
    await request({ url: "/projects", timeout: UPLOAD_TIMEOUT_MS })

    expect(timeout.mock.calls).toEqual([
      [REQUEST_TIMEOUT_MS],
      [UPLOAD_TIMEOUT_MS],
    ])
    expect(REQUEST_TIMEOUT_MS).toBe(15_000)
    expect(UPLOAD_TIMEOUT_MS).toBeGreaterThan(REQUEST_TIMEOUT_MS)
  })

  it("treats the deadline as a retryable network failure", async () => {
    const deadline = new AbortController()
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal)
    stubFetch(hang)

    const pending = request({ url: "/projects" })
    deadline.abort(new DOMException("timed out", "TimeoutError"))

    await expect(pending).rejects.toMatchObject({
      name: "ApiError",
      status: null,
      retryable: true,
      cause: { name: "TimeoutError" },
    })
  })

  it("keeps a deadline while reading the body retryable", async () => {
    const deadline = new AbortController()
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal)
    stubFetch(async (init) => {
      const response = new Response("{}")
      vi.spyOn(response, "text").mockImplementation(() =>
        hang(init).then(() => "")
      )
      return response
    })

    const pending = request({ url: "/projects" })
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    deadline.abort(new DOMException("timed out", "TimeoutError"))

    await expect(pending).rejects.toMatchObject({
      name: "ApiError",
      retryable: true,
    })
  })

  it("rethrows caller cancellation instead of a retryable error", async () => {
    stubFetch(hang)
    const controller = new AbortController()

    const pending = request({ url: "/projects", signal: controller.signal })
    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: "AbortError" })
    await expect(pending).rejects.not.toBeInstanceOf(ApiError)
  })

  it("falls back cleanly when AbortSignal.any is unavailable", async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(
      AbortSignal,
      "any"
    )
    Object.defineProperty(AbortSignal, "any", {
      value: undefined,
      configurable: true,
    })
    try {
      const deadline = new AbortController()
      vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal)
      stubFetch(hang)
      const controller = new AbortController()

      const pending = request({ url: "/projects", signal: controller.signal })
      deadline.abort(new DOMException("timed out", "TimeoutError"))

      await expect(pending).rejects.toMatchObject({
        name: "ApiError",
        retryable: true,
      })
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(AbortSignal, "any", originalDescriptor)
      }
    }
  })
})
