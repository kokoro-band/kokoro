import { useMemo } from "react"
import { Snackbar, useSnackbarAdapter } from "seed-design/ui/snackbar"

import { errorMessage } from "@/lib/error-message"

import { useWorkspaceActions } from "../workspace-queries"

function errorText(cause: unknown) {
  return errorMessage(cause, "처리하지 못했어요. 다시 시도해 주세요.")
}

export function useWorkspaceFeedback() {
  const adapter = useSnackbarAdapter()
  const actions = useWorkspaceActions()
  return useMemo(() => {
    function notify(
      message: string,
      variant: "default" | "positive" | "critical" = "default",
      action?: { label: string; run: () => void }
    ) {
      adapter.create({
        render: () => (
          <Snackbar
            variant={variant}
            message={message}
            {...(action
              ? { actionLabel: action.label, onAction: action.run }
              : {})}
          />
        ),
      })
    }

    async function attempt(task: () => Promise<unknown>, success?: string) {
      try {
        await task()
        if (success) notify(success, "positive")
        return true
      } catch (cause) {
        notify(errorText(cause), "critical")
        return false
      }
    }

    async function each(ids: string[], run: (id: string) => Promise<unknown>) {
      for (const id of ids) await run(id)
    }

    async function trash(ids: string[], message: string) {
      const done = await attempt(() => each(ids, actions.trashProject))
      if (!done) return false
      notify(message, "default", {
        label: "되돌리기",
        run: () =>
          void attempt(
            () => each(ids, actions.restoreProject),
            ids.length > 1
              ? `프로젝트 ${ids.length}개를 되돌렸어요.`
              : "되돌렸어요."
          ),
      })
      return true
    }

    return { actions, notify, attempt, each, trash }
  }, [adapter, actions])
}
