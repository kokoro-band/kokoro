// Shared by ProjectsPage.test.tsx and ProjectCard.test.tsx. Not a test file.
import { act, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { expect, vi } from "vite-plus/test"

export const storage = new Map<string, string>()

export function stubStorage() {
  storage.clear()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
    clear: () => storage.clear(),
  })
}

export async function flush() {
  // React Query notifies on a zero-delay timer, so let a few tasks run too.
  for (let round = 0; round < 4; round++)
    await act(async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
}

function visible(node: Element) {
  // SEED keeps closed menus and listboxes mounted with data-hidden.
  return (
    !node.closest("[hidden]") &&
    !node.closest("[data-hidden]") &&
    !node.closest('[aria-hidden="true"]')
  )
}

function accessibleName(node: Element) {
  const labelledBy = node.getAttribute("aria-labelledby")
  if (labelledBy)
    return labelledBy
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim()
  return (node.getAttribute("aria-label") ?? node.textContent ?? "").trim()
}

export function mount(initial: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  const tree = (node: ReactNode) => (
    <QueryClientProvider client={client}>
      <SnackbarProvider>{node}</SnackbarProvider>
    </QueryClientProvider>
  )
  act(() => root.render(tree(initial)))

  const interactive =
    'button,a[href],input,[role="menuitem"],[role="option"],[role="radio"]'

  function all(name: string, scope: ParentNode = document) {
    return [...scope.querySelectorAll<HTMLElement>(interactive)].filter(
      (node) => visible(node) && accessibleName(node) === name
    )
  }
  function find(name: string, scope: ParentNode = document) {
    return all(name, scope)[0]
  }
  async function click(name: string, scope: ParentNode = document) {
    const target = find(name, scope)
    expect(target, name).toBeDefined()
    act(() => target!.click())
    await flush()
  }
  async function type(name: string, value: string) {
    const input =
      document.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`) ??
      findLabelledInput(name)
    expect(input, name).toBeDefined()
    act(() => {
      // Go through the prototype setter so React sees a real input change.
      Reflect.set(HTMLInputElement.prototype, "value", value, input)
      input!.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await flush()
  }
  function findLabelledInput(name: string) {
    return [...document.querySelectorAll<HTMLInputElement>("input")].find(
      (input) =>
        input.labels &&
        [...input.labels].some((label) => label.textContent?.trim() === name)
    )
  }
  function card(name: string) {
    return [...container.querySelectorAll<HTMLElement>("article")].find(
      (article) => article.querySelector("h3")?.textContent?.trim() === name
    )
  }
  function cardNames() {
    return [...container.querySelectorAll("article h3")].map((node) =>
      node.textContent?.trim()
    )
  }
  const text = () => document.body.textContent ?? ""
  const dialog = () =>
    document.querySelector<HTMLElement>('[role="dialog"], [role="alertdialog"]')

  return {
    container,
    client,
    all,
    find,
    click,
    type,
    card,
    cardNames,
    text,
    dialog,
    rerender: async (node: ReactNode) => {
      act(() => root.render(tree(node)))
      await flush()
    },
    unmount: () => {
      act(() => root.unmount())
      client.clear()
      container.remove()
    },
  }
}
