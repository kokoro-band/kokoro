/// <reference types="node" />
import { readFileSync } from "node:fs"

import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { catalog } from "./data"
import { parseFurnitureCatalog } from "./furniture-catalog"
import {
  LocalAiError,
  parseLocalLayoutIntent,
  requestLocalLayoutIntent,
} from "./local-ai"

const fixtures = JSON.parse(
  readFileSync(
    new URL(
      "../../../../docs/contracts/fixtures/local-layout-intent.json",
      import.meta.url
    ),
    "utf8"
  )
) as {
  valid: { id: string; intent: unknown }[]
  invalid: { id: string; intent: unknown }[]
}

function chatReply(content: string) {
  return new Response(
    JSON.stringify({
      model: "qwen3:4b",
      message: { role: "assistant", content },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  )
}

function untilAborted(signal: AbortSignal | null | undefined) {
  return new Promise<never>((_resolve, reject) => {
    signal?.addEventListener("abort", () => reject(signal.reason))
  })
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** AbortSignal.timeout is not driven by fake timers, so the deadline is fired by hand. */
function controlledDeadline() {
  const deadline = new AbortController()
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValue(deadline.signal)
  return Object.assign(
    () => deadline.abort(new DOMException("Timed out", "TimeoutError")),
    { timeout }
  )
}

const moveIntent = {
  version: 1,
  intents: [{ type: "MOVE", targetQuery: "소파", anchorQuery: "창가" }],
}

describe("local layout intent contract", () => {
  it.each(fixtures.valid)("accepts $id", ({ intent }) => {
    expect(parseLocalLayoutIntent(intent)).toEqual(intent)
  })

  it.each(fixtures.invalid)("rejects $id", ({ intent }) => {
    expect(() => parseLocalLayoutIntent(intent)).toThrow(LocalAiError)
  })

  it.each([
    ["accepts", 100, true],
    ["rejects", 101, false],
  ])("%s %i astral characters in a query", (_label, length, valid) => {
    const intent = {
      version: 1,
      intents: [{ type: "REMOVE", targetQuery: "🪑".repeat(length) }],
    }
    if (valid) expect(parseLocalLayoutIntent(intent)).toEqual(intent)
    else expect(() => parseLocalLayoutIntent(intent)).toThrow(LocalAiError)
  })

  it.each([
    ["accepts", 200, true],
    ["rejects", 201, false],
  ])(
    "%s %i astral characters in a rejection reason",
    (_label, length, valid) => {
      const intent = { version: 1, reject: { reason: "🪑".repeat(length) } }
      if (valid) expect(parseLocalLayoutIntent(intent)).toEqual(intent)
      else expect(() => parseLocalLayoutIntent(intent)).toThrow(LocalAiError)
    }
  )

  it("rejects a rejection with an empty intents list", () => {
    expect(() =>
      parseLocalLayoutIntent({
        version: 1,
        intents: [],
        reject: { reason: "안내" },
      })
    ).toThrow(LocalAiError)
  })

  it.each(["", null, 1])("rejects relation %j", (relation) => {
    const intent = {
      version: 1,
      intents: [
        { type: "MOVE", targetQuery: "소파", anchorQuery: "창문", relation },
      ],
    }
    expect(() => parseLocalLayoutIntent(intent)).toThrow(LocalAiError)
  })
})

describe("requestLocalLayoutIntent", () => {
  it("tells the model how to use relation", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      chatReply(JSON.stringify(moveIntent))
    )
    await requestLocalLayoutIntent("소파를 창문에서 멀리 옮겨줘", {
      catalog,
      fetch,
    })
    const prompt = JSON.parse(fetch.mock.calls[0][1]?.body as string)
      .messages[0].content
    expect(prompt).toMatch(/relation.*NEAR.*FAR_FROM/s)
  })

  it("lets the model decline and says when to", async () => {
    const reply = {
      version: 1,
      reject: { reason: "어떤 가구인지 알려 주세요." },
    }
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      chatReply(JSON.stringify(reply))
    )

    const intent = await requestLocalLayoutIntent("깔끔하게 정리해줘", {
      catalog,
      fetch,
    })

    expect(intent).toEqual(reply)
    const body = JSON.parse(fetch.mock.calls[0][1]?.body as string)
    expect(body.messages[0].content).toMatch(/reject/)
    expect(body.messages[0].content).toMatch(/모호|카탈로그에 없는/)
    // Ollama turns a top-level oneOf of bare "required" rules into a grammar that allows any value,
    // so the format it receives must be two concrete object shapes.
    expect(body.format.oneOf).toBeUndefined()
    expect(body.format.anyOf).toHaveLength(2)
    const [withIntents, withReject] = body.format.anyOf
    expect(withIntents).toMatchObject({
      type: "object",
      required: ["version", "intents"],
    })
    expect(withIntents.properties).not.toHaveProperty("reject")
    expect(withReject).toMatchObject({
      type: "object",
      required: ["version", "reject"],
    })
    expect(withReject.properties).not.toHaveProperty("intents")
    expect(body.format.$defs).toBeDefined()
  })

  it.each([
    [
      "a single unknown furniture",
      [{ type: "ADD", catalogId: "refrigerator" }],
    ],
    [
      "an unknown furniture mixed with a known one",
      [
        { type: "REMOVE", targetQuery: "소파" },
        { type: "ADD", catalogId: "sofa-moss" },
        { type: "ADD", catalogId: "curtain", count: 2 },
      ],
    ],
  ])(
    "turns %s into a rejection instead of a proposal",
    async (_label, intents) => {
      const fetch = vi.fn<typeof globalThis.fetch>(async () =>
        chatReply(JSON.stringify({ version: 1, intents }))
      )

      const answer = await requestLocalLayoutIntent("냉장고를 놓아줘", {
        catalog,
        fetch,
      })

      expect(answer.intents).toBeUndefined()
      expect(answer.reject?.reason).toContain("카탈로그에 없는")
      // The whole request is declined so a half-applied layout is never proposed.
      expect(answer).toEqual({
        version: 1,
        reject: { reason: expect.stringContaining("카탈로그에 없는") },
      })
    }
  )

  it("keeps a request whose furniture is all in the catalog", async () => {
    const same = {
      version: 1,
      intents: [
        { type: "ADD", catalogId: "sofa-moss", count: 2 },
        { type: "MOVE", targetQuery: "의자", anchorQuery: "창가" },
      ],
    }
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      chatReply(JSON.stringify(same))
    )

    expect(
      await requestLocalLayoutIntent("모스 소파 두 개 놓고 의자를 옮겨줘", {
        catalog,
        fetch,
      })
    ).toEqual(same)
  })

  it("sends only catalog ids, names and footprints to the local model", async () => {
    const serverCatalog = parseFurnitureCatalog({
      version: 1,
      unit: "m",
      dimensionKind: "example",
      priceKind: "example",
      currency: "KRW",
      sourceAssetCount: 1,
      items: [
        {
          id: "bench-server",
          name: "서버 벤치",
          category: "의자",
          description: "서버에만 있는 벤치",
          price: 120000,
          width: 1.4,
          depth: 0.4,
          color: "#123456",
          modelUrl: "/models/bench-server.glb",
          provenance: { license: "CC0-1.0", sourceUrl: "https://example.com" },
        },
      ],
    })
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      chatReply(JSON.stringify(moveIntent))
    )

    const intent = await requestLocalLayoutIntent("소파를 창가로 옮겨줘", {
      catalog: [...catalog, ...serverCatalog],
      fetch,
    })

    expect(intent).toEqual(moveIntent)
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe("http://127.0.0.1:11434/api/chat")
    expect(init?.method).toBe("POST")
    expect(init?.credentials).toBe("omit")
    expect(init).toMatchObject({ targetAddressSpace: "loopback" })
    expect(new Headers(init?.headers).has("Authorization")).toBe(false)
    const body = JSON.parse(init?.body as string)
    expect(body).toMatchObject({ model: "qwen3:4b", stream: false })
    const sent = JSON.stringify(body.messages)
    expect(sent).toContain("소파를 창가로 옮겨줘")
    expect(sent).toContain("sofa-cloud")
    expect(sent).toContain("클라우드 소파")
    expect(body.messages[0].content).toContain(
      JSON.stringify({
        id: "bench-server",
        name: "서버 벤치",
        width: 1.4,
        depth: 0.4,
      })
    )
    for (const item of catalog) {
      expect(sent).not.toContain(item.description)
      if (item.modelUrl) expect(sent).not.toContain(item.modelUrl)
    }
    expect(sent).not.toMatch(
      /price|color|floorPlan|token|서버에만|120000|#123456|bench-server\.glb|provenance|CC0|example\.com/i
    )
  })

  it("explains a missing model", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(JSON.stringify({ error: "model 'qwen3:4b' not found" }), {
          status: 404,
        })
    )

    await expect(
      requestLocalLayoutIntent("의자를 치워줘", { catalog, fetch })
    ).rejects.toMatchObject({
      kind: "model-missing",
      message: expect.stringContaining("ollama pull qwen3:4b"),
    })
  })

  it("covers both a stopped Ollama and a browser permission denial when nothing answers", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      throw new TypeError("Failed to fetch")
    })

    const error = await requestLocalLayoutIntent("의자를 치워줘", {
      catalog,
      fetch,
    }).catch((cause: unknown) => cause)

    expect(error).toMatchObject({ kind: "unreachable" })
    expect((error as Error).message).toContain("Ollama를 실행")
    expect((error as Error).message).toContain("로컬 네트워크 접근")
  })

  it("does not blame the connection when Ollama answers with an error", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(JSON.stringify({ error: "out of memory" }), {
          status: 500,
        })
    )

    const error = await requestLocalLayoutIntent("의자를 치워줘", {
      catalog,
      fetch,
    }).catch((cause: unknown) => cause)

    expect(error).toMatchObject({ kind: "failed" })
    expect((error as Error).message).not.toContain("연결")
  })

  it("explains a blocked browser origin when Ollama answers without CORS", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
      if (init?.mode === "no-cors") return new Response(null, { status: 200 })
      throw new TypeError("Failed to fetch")
    })

    await expect(
      requestLocalLayoutIntent("의자를 치워줘", { catalog, fetch })
    ).rejects.toMatchObject({
      kind: "blocked",
      message: expect.stringContaining("OLLAMA_ORIGINS"),
    })
  })

  it.each([
    ["not JSON", "소파를 옮길게요"],
    [
      "coordinates",
      JSON.stringify({
        version: 1,
        intents: [{ type: "MOVE", targetQuery: "소파", x: 1 }],
      }),
    ],
  ])("rejects a reply that is %s", async (_label, content) => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => chatReply(content))

    await expect(
      requestLocalLayoutIntent("소파를 옮겨줘", { catalog, fetch })
    ).rejects.toMatchObject({ kind: "invalid-response" })
  })

  it("does not call the model for an empty command", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()

    await expect(
      requestLocalLayoutIntent("   ", { catalog, fetch })
    ).rejects.toThrow()
    expect(fetch).not.toHaveBeenCalled()
  })

  it("keeps the deadline when the caller passes its own signal", async () => {
    const expire = controlledDeadline()
    const fetch = vi.fn<typeof globalThis.fetch>((_url, init) =>
      untilAborted(init?.signal)
    )

    const result = requestLocalLayoutIntent("의자를 치워줘", {
      catalog,
      fetch,
      signal: new AbortController().signal,
    })
    const settled = expect(result).rejects.toMatchObject({ kind: "timeout" })
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expire()
    await settled
    expect(expire.timeout).toHaveBeenCalledWith(60_000)
  })

  it("reports a deadline hit while reading the reply body as a timeout", async () => {
    const expire = controlledDeadline()
    const fetch = vi.fn<typeof globalThis.fetch>(
      async (_url, init) =>
        new Response(
          new ReadableStream({
            start(controller) {
              init?.signal?.addEventListener("abort", () =>
                controller.error(init.signal?.reason)
              )
            },
          }),
          { status: 200 }
        )
    )

    const result = requestLocalLayoutIntent("의자를 치워줘", { catalog, fetch })
    const settled = expect(result).rejects.toMatchObject({ kind: "timeout" })
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expire()
    await settled
  })

  it("treats a caller abort as cancellation, not a local AI failure", async () => {
    const controller = new AbortController()
    const fetch = vi.fn<typeof globalThis.fetch>((_url, init) =>
      untilAborted(init?.signal)
    )

    const result = requestLocalLayoutIntent("의자를 치워줘", {
      catalog,
      fetch,
      signal: controller.signal,
    })
    controller.abort()

    await expect(result).rejects.toMatchObject({ name: "AbortError" })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
