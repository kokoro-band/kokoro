import { useRef, useState } from "react"
import { Snackbar, useSnackbarAdapter } from "seed-design/ui/snackbar"

import { templateToProject } from "../templates"
import type { DesignTemplate, ProjectOrigin } from "../types"
import {
  useWorkspaceActions,
  type WorkspaceActions,
} from "../workspace-queries"

import { errorMessage } from "@/lib/error-message"

type StartInput = Parameters<WorkspaceActions["createAndOpen"]>[0]

export function templateProjectInput(
  template: DesignTemplate,
  name: string,
  origin: ProjectOrigin
) {
  const { room, furniture } = templateToProject(template, {
    id: template.id,
    name,
  })
  return { name, room, furniture, origin } satisfies StartInput
}

export function useStartProject() {
  const actions = useWorkspaceActions()
  const snackbar = useSnackbarAdapter()
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)

  function notifyError(error: unknown, fallback: string) {
    snackbar.create({
      render: () => (
        <Snackbar variant="critical" message={errorMessage(error, fallback)} />
      ),
    })
  }

  async function start(input: StartInput) {
    if (pending.current) return false
    pending.current = true
    setBusy(true)
    try {
      await actions.createAndOpen(input)
      return true
    } catch (error) {
      notifyError(error, "프로젝트를 만들지 못했어요. 다시 시도해 주세요.")
      return false
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  async function importFile(file: File) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const created = await actions.importFile(file)
      actions.openProject(created.id)
    } catch (error) {
      notifyError(error, "프로젝트 파일을 열지 못했어요.")
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return { busy, start, importFile }
}
