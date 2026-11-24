import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
import { IconCheckmarkFatFill } from "@karrotmarket/react-monochrome-icon"
import {
  ActionButton,
  Checkbox,
  RadioGroup,
  RadioGroupField,
} from "@seed-design/react"
import { useQueryClient } from "@tanstack/react-query"
import { Callout } from "seed-design/ui/callout"
import {
  TabsContent,
  TabsList,
  TabsRoot,
  TabsTrigger,
} from "seed-design/ui/tabs"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import { errorMessage } from "@/lib/error-message"
import { FileInput } from "@/components/kokoro/FileInput"
import { PageHeader } from "@/components/kokoro/PageHeader"
import { Type } from "@/components/kokoro/Type"
import { recordActivity } from "@/features/activity/activity-log"
import { supportUrl } from "@/features/help/support"
import { workspaceKeys } from "@/features/home/workspace-queries"
import { projectKeys } from "@/features/studio/project-queries"
import { isServerMode } from "@/features/studio/project-api"
import { routeHref } from "@/lib/hash-route"

import { version } from "../../../../package.json"
import { downloadBackup, maxBackupBytes, restoreBackup } from "../backup"
import {
  formatBytes,
  localDataUsage,
  siteStorageEstimate,
  wipeLocalData,
} from "../local-data"
import {
  maxDisplayNameLength,
  startViews,
  updatePreferences,
  usePreferences,
  type StartView,
} from "../preferences"
import { formatLength, lengthUnitLabels, lengthUnits } from "../units"
import { WipeDataDialog } from "./WipeDataDialog"

const startViewLabels: Record<StartView, string> = {
  auto: "자동 (방이 있으면 배치, 없으면 구조)",
  structure: "구조",
  arrange: "배치",
}

const sampleLength = 2.4

export function SettingsPage() {
  return (
    <div className="home-page settings-page">
      <PageHeader title="설정" description="설정은 이 브라우저에만 저장돼요." />
      <TabsRoot
        defaultValue="general"
        size="medium"
        triggerLayout="hug"
        className="settings-tabs"
      >
        <TabsList aria-label="설정 분류">
          <TabsTrigger value="general">일반</TabsTrigger>
          <TabsTrigger value="storage">저장 공간</TabsTrigger>
          <TabsTrigger value="about">정보</TabsTrigger>
        </TabsList>
        <TabsContent value="general" className="settings-panel">
          <GeneralSettings />
        </TabsContent>
        <TabsContent value="storage" className="settings-panel">
          <StorageSettings />
        </TabsContent>
        <TabsContent value="about" className="settings-panel">
          <AboutSettings />
        </TabsContent>
      </TabsRoot>
    </div>
  )
}

function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  id: string
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section className="settings-section" aria-labelledby={id}>
      <div className="settings-section-head">
        <Type variant="label" as="h2" id={id}>
          {title}
        </Type>
        {description && (
          <Type variant="description" as="p">
            {description}
          </Type>
        )}
      </div>
      <div className="settings-section-body">{children}</div>
    </section>
  )
}

function ChoiceGroup<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: Value
  options: readonly { value: Value; label: string }[]
  onChange: (value: Value) => void
}) {
  return (
    <RadioGroupField.Root
      value={value}
      onValueChange={(next) => {
        const option = options.find((item) => item.value === next)
        if (option) onChange(option.value)
      }}
      aria-label={label}
    >
      <RadioGroup.Root className="settings-choices">
        {options.map((option) => (
          <RadioGroup.Item
            key={option.value}
            value={option.value}
            size="medium"
          >
            <RadioGroup.ItemHiddenInput />
            <RadioGroup.ItemControl>
              <RadioGroup.ItemIndicator />
            </RadioGroup.ItemControl>
            <RadioGroup.ItemLabel>{option.label}</RadioGroup.ItemLabel>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </RadioGroupField.Root>
  )
}

function GeneralSettings() {
  const preferences = usePreferences()
  const [name, setName] = useState(preferences.displayName)
  const [saved, setSaved] = useState<string | null>(null)

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const ok = updatePreferences({ displayName: name })
    setSaved(
      ok
        ? "이름을 저장했어요."
        : "브라우저 저장소에 저장하지 못했어요. 이번 방문에만 쓰여요."
    )
  }

  return (
    <>
      <SettingsSection
        id="settings-name"
        title="표시 이름"
        description="홈 화면 인사말에 쓰여요. 로그인 계정과는 관계없어요."
      >
        <form className="settings-inline-form" onSubmit={saveName} noValidate>
          <TextField
            size="medium"
            value={name}
            onValueChange={({ value }) => {
              setName(value)
              setSaved(null)
            }}
            maxGraphemeCount={maxDisplayNameLength}
          >
            <TextFieldInput
              aria-label="표시 이름"
              name="display-name"
              placeholder="예: 민지"
              autoComplete="nickname"
            />
          </TextField>
          <ActionButton type="submit" variant="neutralWeak" size="medium">
            이름 저장
          </ActionButton>
        </form>
        {saved && (
          <Type variant="caption" as="p" role="status">
            {saved}
          </Type>
        )}
      </SettingsSection>
      <SettingsSection
        id="settings-start-view"
        title="새 프로젝트 시작 화면"
        description="새로 만든 프로젝트를 처음 열 때 보여 줄 화면이에요."
      >
        <ChoiceGroup
          label="새 프로젝트 시작 화면"
          value={preferences.startView}
          options={startViews.map((view) => ({
            value: view,
            label: startViewLabels[view],
          }))}
          onChange={(startView) => updatePreferences({ startView })}
        />
      </SettingsSection>
      <SettingsSection
        id="settings-unit"
        title="길이 단위"
        description="치수를 보여 줄 단위예요. 저장은 언제나 미터로 해요."
      >
        {/* TODO(lead): editors still show meters; wire useLengthUnit() and formatLength(). */}
        <ChoiceGroup
          label="길이 단위"
          value={preferences.lengthUnit}
          options={lengthUnits.map((unit) => ({
            value: unit,
            label: lengthUnitLabels[unit],
          }))}
          onChange={(lengthUnit) => updatePreferences({ lengthUnit })}
        />
        <Type variant="caption" as="p" numeric>
          예: 천장 높이 {formatLength(sampleLength, preferences.lengthUnit)}
        </Type>
      </SettingsSection>
      <SettingsSection
        id="settings-motion"
        title="움직임"
        description="기기 설정에서 동작 줄이기를 켜 두어도 같은 효과가 나요."
      >
        <Checkbox.Root
          size="medium"
          checked={preferences.reduceMotion}
          onCheckedChange={(reduceMotion) =>
            updatePreferences({ reduceMotion: reduceMotion === true })
          }
          className="settings-checkbox"
        >
          <Checkbox.HiddenInput />
          <Checkbox.Control size="medium" tone="brand">
            <Checkbox.Indicator checked={<IconCheckmarkFatFill />} />
          </Checkbox.Control>
          <Checkbox.Label>화면 전환 애니메이션 줄이기</Checkbox.Label>
        </Checkbox.Root>
      </SettingsSection>
    </>
  )
}

function StorageSettings() {
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [usage, setUsage] = useState(localDataUsage)
  const [estimate, setEstimate] =
    useState<Awaited<ReturnType<typeof siteStorageEstimate>>>(null)
  const [status, setStatus] = useState<{
    tone: "ok" | "error"
    text: string
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [wipeOpen, setWipeOpen] = useState(false)

  async function refresh() {
    setUsage(localDataUsage())
    setEstimate(await siteStorageEstimate())
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: workspaceKeys.all }),
      queryClient.invalidateQueries({ queryKey: projectKeys.all }),
    ])
  }

  useEffect(function readSiteEstimate() {
    let current = true
    void siteStorageEstimate().then((value) => {
      if (current) setEstimate(value)
    })
    return () => {
      current = false
    }
  }, [])

  function backup() {
    const count = downloadBackup()
    setStatus({
      tone: "ok",
      text: `프로젝트 ${count}개를 백업 파일로 내려받았어요.`,
    })
  }

  async function restore(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setStatus(null)
    try {
      if (file.size > maxBackupBytes)
        throw new Error(
          "백업 파일이 너무 커요. 50MB 이하의 파일을 골라 주세요."
        )
      const { restored, skipped } = await restoreBackup(await file.text())
      const text =
        `프로젝트 ${restored}개를 새로 복원했어요.` +
        (skipped ? ` 읽을 수 없는 프로젝트 ${skipped}개는 건너뛰었어요.` : "")
      setStatus({ tone: "ok", text })
      recordActivity({ kind: "backup", message: text })
    } catch (cause) {
      setStatus({
        tone: "error",
        text: errorMessage(cause, "복원하지 못했어요."),
      })
    } finally {
      setBusy(false)
      await refresh()
    }
  }

  async function wipe() {
    try {
      await wipeLocalData()
      setStatus({
        tone: "ok",
        text: "이 브라우저의 코코로 데이터를 모두 지웠어요.",
      })
    } catch (cause) {
      setStatus({
        tone: "error",
        text: errorMessage(cause, "지우지 못했어요."),
      })
    }
    await refresh()
  }

  return (
    <>
      <SettingsSection
        id="settings-usage"
        title="사용량"
        description="코코로가 이 브라우저에 저장한 내용이에요."
      >
        <dl className="settings-facts">
          <div>
            <Type variant="description" as="dt">
              로컬 프로젝트
            </Type>
            <Type variant="label" as="dd" numeric>
              로컬 프로젝트 {usage.projects}개
            </Type>
          </div>
          <div>
            <Type variant="description" as="dt">
              프로젝트와 설정
            </Type>
            <Type variant="label" as="dd" numeric>
              약 {formatBytes(usage.bytes)}
            </Type>
          </div>
          {estimate && (
            <div>
              <Type variant="description" as="dt">
                이 사이트 전체 (렌더 이미지 포함)
              </Type>
              <Type variant="label" as="dd" numeric>
                약 {formatBytes(estimate.usage)}
                {estimate.quota ? ` / ${formatBytes(estimate.quota)}` : ""}
              </Type>
            </div>
          )}
        </dl>
      </SettingsSection>
      <SettingsSection
        id="settings-backup"
        title="백업과 복원"
        description="모든 로컬 프로젝트와 폴더를 파일 하나로 내려받아요. 복원하면 새 프로젝트로 추가되고 기존 프로젝트는 그대로 남아요."
      >
        {isServerMode && (
          <Callout
            tone="informative"
            description="서버 모드에서는 서버가 프로젝트를 보관해요. 백업과 복원은 로컬 데모 프로젝트에만 쓸 수 있어요."
          />
        )}
        <div className="settings-actions">
          <ActionButton
            type="button"
            variant="neutralWeak"
            size="medium"
            disabled={isServerMode}
            onClick={backup}
          >
            전체 백업 다운로드
          </ActionButton>
          <ActionButton
            type="button"
            variant="neutralWeak"
            size="medium"
            disabled={isServerMode || busy}
            loading={busy}
            onClick={() => fileRef.current?.click()}
          >
            백업에서 복원
          </ActionButton>
          <FileInput
            inputRef={fileRef}
            accept="application/json,.json"
            label="백업 파일"
            onFile={(file) => void restore(file)}
          />
        </div>
        {status && (
          <Type
            variant="caption"
            as="p"
            role={status.tone === "error" ? "alert" : "status"}
            color={status.tone === "error" ? "fg.critical" : undefined}
          >
            {status.text}
          </Type>
        )}
      </SettingsSection>
      <SettingsSection
        id="settings-wipe"
        title="데이터 지우기"
        description={
          isServerMode
            ? "이 브라우저의 즐겨찾기와 폴더와 설정과 알림을 지워요. 서버의 프로젝트는 지우지 않아요."
            : "이 브라우저의 프로젝트와 폴더와 설정과 알림을 모두 지워요. 되돌릴 수 없어요."
        }
      >
        <div className="settings-actions">
          <ActionButton
            type="button"
            variant="criticalSolid"
            size="medium"
            onClick={() => setWipeOpen(true)}
          >
            모든 로컬 데이터 지우기
          </ActionButton>
        </div>
      </SettingsSection>
      <WipeDataDialog
        open={wipeOpen}
        onOpenChange={setWipeOpen}
        onConfirm={wipe}
      />
    </>
  )
}

function AboutSettings() {
  return (
    <>
      <SettingsSection id="settings-app" title="코코로">
        <dl className="settings-facts">
          <div>
            <Type variant="description" as="dt">
              버전
            </Type>
            <Type variant="label" as="dd" numeric>
              버전 {version}
            </Type>
          </div>
          <div>
            <Type variant="description" as="dt">
              실행 방식
            </Type>
            <Type variant="label" as="dd">
              {isServerMode
                ? "서버 연결 (프로젝트를 서버에 저장)"
                : "로컬 데모 (이 브라우저에 저장)"}
            </Type>
          </div>
          <div>
            <Type variant="description" as="dt">
              언어
            </Type>
            <Type variant="label" as="dd">
              현재 한국어만 지원해요.
            </Type>
          </div>
        </dl>
      </SettingsSection>
      <SettingsSection
        id="settings-support"
        title="도움이 필요하면"
        description="아직 채팅 상담은 없어요. 문제나 제안은 GitHub 이슈로 남겨 주시면 팀이 확인해요."
      >
        <div className="settings-actions">
          <ActionButton asChild variant="neutralWeak" size="medium">
            <a href={supportUrl} target="_blank" rel="noreferrer">
              문의하기
            </a>
          </ActionButton>
          <ActionButton asChild variant="ghost" size="medium">
            <a href={routeHref({ name: "guide", sectionId: null })}>
              사용 가이드
            </a>
          </ActionButton>
          <ActionButton asChild variant="ghost" size="medium">
            <a href={routeHref({ name: "updates" })}>업데이트 소식</a>
          </ActionButton>
        </div>
      </SettingsSection>
    </>
  )
}
