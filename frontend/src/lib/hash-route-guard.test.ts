// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vite-plus/test"

import { guardLeaving, navigate, subscribeRoute } from "./hash-route"

const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  window.location.hash = ""
})

it("asks the leave guard before any route subscriber sees the change", () => {
  window.location.hash = "#/project/a"
  window.dispatchEvent(new HashChangeEvent("hashchange"))
  const seen = vi.fn()
  cleanups.push(subscribeRoute(seen))
  cleanups.push(guardLeaving(() => false))
  window.location.hash = "#/projects"
  window.dispatchEvent(new HashChangeEvent("hashchange"))
  expect(seen).not.toHaveBeenCalled()
  expect(window.location.hash).toBe("#/project/a")
})

it("publishes the change once the guard lets it through", () => {
  window.location.hash = "#/project/a"
  window.dispatchEvent(new HashChangeEvent("hashchange"))
  const seen = vi.fn()
  const guard = vi.fn(() => true)
  cleanups.push(subscribeRoute(seen))
  cleanups.push(subscribeRoute(() => {}))
  cleanups.push(guardLeaving(guard))
  window.location.hash = "#/projects"
  window.dispatchEvent(new HashChangeEvent("hashchange"))
  expect(guard).toHaveBeenCalledTimes(1)
  expect(guard).toHaveBeenCalledWith("#/projects")
  expect(seen).toHaveBeenCalled()
})

it("does not ask again for a navigation the caller already approved", () => {
  window.location.hash = "#/project/a"
  window.dispatchEvent(new HashChangeEvent("hashchange"))
  const seen = vi.fn()
  const guard = vi.fn(() => false)
  cleanups.push(subscribeRoute(seen))
  cleanups.push(guardLeaving(guard))
  navigate({ name: "home", create: "chooser" }, { approved: true })
  window.dispatchEvent(new HashChangeEvent("hashchange"))
  expect(guard).not.toHaveBeenCalled()
  expect(seen).toHaveBeenCalled()
})

it("asks before an in-app link writes history and keeps the page when refused", () => {
  window.location.hash = "#/project/a"
  window.dispatchEvent(new HashChangeEvent("hashchange"))
  cleanups.push(subscribeRoute(() => {}))
  const guard = vi.fn(() => false)
  cleanups.push(guardLeaving(guard))
  const link = document.createElement("a")
  link.href = "#/"
  document.body.append(link)
  cleanups.push(() => link.remove())
  const click = new MouseEvent("click", { bubbles: true, cancelable: true })
  link.dispatchEvent(click)
  expect(guard).toHaveBeenCalledWith("#/")
  expect(click.defaultPrevented).toBe(true)
})
