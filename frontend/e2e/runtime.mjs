import { isAbsolute, resolve } from "node:path"
import { createServer } from "node:net"
import { statfs } from "node:fs/promises"

/** @param {string[]} args */
export function playwrightArguments(args = []) {
  const command = ["exec", "playwright", "test"]
  let project
  let suite
  for (const arg of args) {
    if (["--project=desktop", "--project=narrow"].includes(arg) && !project)
      project = arg
    else if (arg === "--suite=uploads" && !suite) suite = "uploads.spec.ts"
    else
      throw new Error(
        "Use no arguments, --project=desktop or --project=narrow, optionally --suite=uploads"
      )
  }
  return [...command, ...(project ? [project] : []), ...(suite ? [suite] : [])]
}

// Do not pass Spring overrides, production credentials, NODE_OPTIONS or JAVA_TOOL_OPTIONS.
export function isolatedEnvironment(source = process.env) {
  return Object.fromEntries(
    ["PATH", "HOME", "USER", "LOGNAME", "TMPDIR", "JAVA_HOME", "SystemRoot"]
      .filter((key) => typeof source[key] === "string")
      .map((key) => [key, source[key]])
  )
}

export async function requireDiskSpace(path) {
  const { bavail, bsize } = await statfs(path)
  if (bavail * bsize < 1024 ** 3)
    throw new Error(
      "E2E needs at least 1 GiB free before building. No files were removed."
    )
}

export async function unusedPort() {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", resolve)
  })
  const port = server.address().port
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  )
  return port
}

/** @param {() => Promise<boolean>} probe
 * @param {{timeoutMs?: number, alive?: () => boolean, signal?: AbortSignal}} options
 */
export async function waitUntil(
  probe,
  { timeoutMs = 60_000, alive = () => true, signal } = {}
) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new Error("E2E interrupted")
    if (!alive()) throw new Error("E2E service exited before becoming ready")
    if (await probe()) return
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error("E2E service readiness timed out")
}

export function serverTestSetup(args, frontend, source = process.env) {
  const live = args[0] === "--ollama-live"
  const ollama = live || args[0] === "--ollama"
  const command = playwrightArguments(ollama ? args.slice(1) : args)
  if (!ollama) {
    // The complete catalog and layout suites need more time than a focused run.
    let timeoutMinutes = 56
    if (args.includes("--project=desktop")) timeoutMinutes = 32
    if (args.includes("--project=narrow")) timeoutMinutes = 24
    if (args.includes("--suite=uploads")) timeoutMinutes = 15
    return {
      backend: resolve(frontend, "../backend"),
      args: command,
      timeoutMs: timeoutMinutes * 60_000,
    }
  }
  const backend = source.KOKORO_E2E_BACKEND ?? resolve(frontend, "../backend")
  if (!isAbsolute(backend))
    throw new Error("Ollama integration requires an absolute backend path")
  return {
    backend,
    timeoutMs: 15 * 60_000,
    args: [
      ...command,
      live
        ? "--config=playwright.ollama-live.config.ts"
        : "--config=playwright.ollama.config.ts",
    ],
  }
}
