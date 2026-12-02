import {
  mutationOptions,
  queryOptions,
  type MutationOptions,
  type QueryClient,
} from "@tanstack/react-query"

import { ApiError } from "@/lib/http-client"
import { guardWrites } from "./local-project-store"
import { WriteCancelledError } from "./project-write-queue"

import {
  confirmCommand,
  createProject,
  getProject,
  isServerMode,
  saveFloors,
  saveProject,
  saveRoom,
  sendCommand,
  uploadPlan,
} from "./project-api"
import type { Furniture, Point2, Project, RoomModel } from "./types"

export const projectKeys = {
  all: ["projects"] as const,
  list: ["projects", "list"] as const,
  detail: (projectId: string) =>
    [...projectKeys.all, "detail", projectId] as const,
  create: () => [...projectKeys.all, "create"] as const,
  layout: (projectId: string) =>
    [...projectKeys.detail(projectId), "layout"] as const,
  room: (projectId: string) =>
    [...projectKeys.detail(projectId), "room"] as const,
  floors: (projectId: string) =>
    [...projectKeys.detail(projectId), "floors"] as const,
  floorPlan: (projectId: string) =>
    [...projectKeys.detail(projectId), "floor-plan"] as const,
  command: (projectId: string) =>
    [...projectKeys.detail(projectId), "command"] as const,
}

export function shouldRetryProjectRequest(
  failureCount: number,
  error: unknown
) {
  return error instanceof ApiError && error.retryable && failureCount < 2
}

export function projectQueryOptions(projectId: string) {
  return queryOptions({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => getProject(projectId),
  })
}

/**
 * Run the mutation directly so a request already sent can finish after the component unmounts.
 * `isOpen` is checked before every attempt, so a closed editor never starts a paused or retried write.
 */
export function executeProjectMutation<TData, TVariables>(
  queryClient: QueryClient,
  options: MutationOptions<TData, Error, TVariables>,
  variables: TVariables,
  isOpen: () => boolean = () => true
) {
  const mutationFn = options.mutationFn
  return queryClient
    .getMutationCache()
    .build(queryClient, {
      ...options,
      // Browser-only saves must not wait for the network.
      ...(isServerMode ? {} : { networkMode: "always" as const }),
      mutationFn: (value: TVariables, context) => {
        if (!isOpen()) return Promise.reject(new WriteCancelledError())
        return guardWrites(isOpen, () => mutationFn!(value, context))
      },
    })
    .execute(variables)
}

function cacheProject(queryClient: QueryClient, project: Project) {
  queryClient.setQueryData(projectKeys.detail(project.id), project)
}

export function createProjectMutationOptions(queryClient: QueryClient) {
  return mutationOptions({
    mutationKey: projectKeys.create(),
    mutationFn: createProject,
    retry: false,
    onSuccess: (project) => cacheProject(queryClient, project),
  })
}

export function saveProjectMutationOptions(
  queryClient: QueryClient,
  projectId: string
) {
  return mutationOptions({
    mutationKey: projectKeys.layout(projectId),
    mutationFn: saveProject,
    retry: shouldRetryProjectRequest,
    onSuccess: (project) => cacheProject(queryClient, project),
  })
}

export function saveFloorsMutationOptions(
  queryClient: QueryClient,
  projectId: string
) {
  return mutationOptions({
    mutationKey: projectKeys.floors(projectId),
    mutationFn: saveFloors,
    retry: shouldRetryProjectRequest,
    onSuccess: (project) => cacheProject(queryClient, project),
  })
}

export function saveRoomMutationOptions(
  queryClient: QueryClient,
  projectId: string
) {
  return mutationOptions({
    mutationKey: projectKeys.room(projectId),
    mutationFn: ({
      project,
      room,
      furniture,
    }: {
      project: Project
      room: RoomModel
      furniture?: Furniture[]
    }) =>
      furniture ? saveRoom(project, room, furniture) : saveRoom(project, room),
    retry: shouldRetryProjectRequest,
    onSuccess: (project) => cacheProject(queryClient, project),
  })
}

export function uploadPlanMutationOptions(
  queryClient: QueryClient,
  projectId: string
) {
  return mutationOptions({
    mutationKey: projectKeys.floorPlan(projectId),
    mutationFn: ({ project, file }: { project: Project; file: File }) =>
      uploadPlan(project, file),
    retry: false,
    onSuccess: (project) => cacheProject(queryClient, project),
  })
}

export function sendCommandMutationOptions(
  queryClient: QueryClient,
  projectId: string
) {
  return mutationOptions({
    mutationKey: projectKeys.command(projectId),
    mutationFn: ({
      project,
      message,
      focus,
      furnitureId,
    }: {
      project: Project
      message: string
      focus?: Point2[]
      furnitureId?: string
    }) => sendCommand(project, message, focus, furnitureId),
    retry: false,
    onSuccess: (response) => cacheProject(queryClient, response.project),
  })
}

export function confirmCommandMutationOptions(
  queryClient: QueryClient,
  projectId: string
) {
  return mutationOptions({
    mutationKey: [...projectKeys.command(projectId), "confirm"],
    mutationFn: ({
      project,
      proposalId,
    }: {
      project: Project
      proposalId: string
    }) => confirmCommand(project, proposalId),
    retry: false,
    onSuccess: (response) => cacheProject(queryClient, response.project),
  })
}
