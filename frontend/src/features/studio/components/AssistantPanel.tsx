import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type Ref,
  type SubmitEvent,
} from "react"
import { IconPaperplaneTiltedFill } from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Chip, Icon, ScrollFog } from "@seed-design/react"
import { Badge } from "seed-design/ui/badge"
import { ProgressCircle } from "seed-design/ui/progress-circle"
import { TextField, TextFieldTextarea } from "seed-design/ui/text-field"

import { Type } from "@/components/kokoro/Type"
import { isServerMode } from "@/features/studio/project-api"
import type { ChatMessage } from "@/features/studio/types"
import { chatInputError, maxChatLength } from "../input-limits"

const ruleSuggestions = [
  "미니멀한 거실로 꾸며줘",
  "창가에 의자를 옮겨줘",
  "소파 옆에 화분을 놓아줘",
]
const webGpuSuggestions = [
  "의자를 90도 회전해줘",
  "소파 옆에 화분을 놓아줘",
  "소파를 삭제해줘",
]

export function AssistantPanel({
  messages,
  input,
  roomName,
  chatBusy,
  busy,
  engine = "rules",
  browserAiStatus = "",
  onEngineChange,
  onStopAi,
  onInputChange,
  onSend,
  inputRef,
  autoFocus = false,
}: {
  messages: ChatMessage[]
  input: string
  roomName: string | null
  chatBusy: boolean
  busy: boolean
  engine?: "rules" | "webgpu" | "ollama"
  browserAiStatus?: string
  onEngineChange?: (engine: "rules" | "webgpu" | "ollama") => void
  onStopAi?: () => void
  onInputChange: (input: string) => void
  onSend: (text: string) => void
  inputRef?: Ref<HTMLTextAreaElement>
  /** 모바일 시트처럼 패널을 열자마자 입력하게 할 때 */
  autoFocus?: boolean
}) {
  const logRef = useRef<HTMLDivElement>(null)
  const error = chatInputError(input)

  useEffect(
    function scrollToLatestMessage() {
      const log = logRef.current
      if (log) log.scrollTop = log.scrollHeight
    },
    [messages.length, chatBusy]
  )

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!busy && !error) onSend(input)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return
    // 한글 IME가 글자를 확정하는 Enter는 브라우저에 넘기고 보내지 않습니다. Safari는 isComposing 대신 229를 줍니다.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (!busy && !error) onSend(input)
  }

  return (
    <div className="assistant">
      <div className="assistant-context">
        <Type variant="caption">
          {roomName
            ? `${roomName}에 놓을 가구를 요청해요`
            : "집 전체에 가구를 요청해요"}
        </Type>
        <Badge
          tone={isServerMode ? "informative" : "neutral"}
          variant="weak"
          size="medium"
        >
          {isServerMode
            ? engine === "ollama"
              ? "Ollama 배치"
              : "서버 배치"
            : engine === "webgpu"
              ? "브라우저 AI"
              : "규칙 기반 데모"}
        </Badge>
      </div>
      {onEngineChange && (
        <div
          className="assistant-engine"
          role="group"
          aria-label="배치 요청 방식"
        >
          <ActionButton
            type="button"
            size="small"
            variant={engine === "rules" ? "neutralSolid" : "neutralWeak"}
            aria-pressed={engine === "rules"}
            disabled={busy}
            onClick={() => onEngineChange("rules")}
          >
            규칙 기반
          </ActionButton>
          <ActionButton
            type="button"
            size="small"
            variant={engine !== "rules" ? "neutralSolid" : "neutralWeak"}
            aria-pressed={engine !== "rules"}
            disabled={busy}
            onClick={() => onEngineChange(isServerMode ? "ollama" : "webgpu")}
          >
            {isServerMode ? "이 PC의 Ollama 사용" : "이 기기에서 AI 실행"}
          </ActionButton>
        </div>
      )}
      {engine !== "rules" && (
        <Type variant="description" as="p" role="status">
          {browserAiStatus ||
            (engine === "webgpu"
              ? "첫 요청에 약 570MB 모델 파일을 다운로드합니다. 제안을 확인한 뒤 적용할 수 있어요."
              : "Ollama와 qwen3:4b가 필요해요. 이 PC에서 요청을 해석하고 서버가 검증한 제안을 확인한 뒤 적용해요.")}
        </Type>
      )}
      {engine !== "rules" && chatBusy && onStopAi && (
        <div className="assistant-stop">
          <ActionButton
            type="button"
            size="small"
            variant="neutralWeak"
            onClick={onStopAi}
          >
            모델 요청 중단
          </ActionButton>
        </div>
      )}
      <div className="assistant-log" ref={logRef}>
        <div className="assistant-messages" role="log" aria-label="배치 대화">
          {messages.map((message) => (
            <div
              key={message.id}
              className={`assistant-message is-${message.role}`}
            >
              <Type variant="body" as="p">
                {message.text}
              </Type>
            </div>
          ))}
        </div>
        {/* 진행 표시는 대화 기록 밖에 두어 읽기 프로그램이 대기 문구를 대화로 읽지 않게 합니다. */}
        {chatBusy && (
          <div className="assistant-message is-assistant loading-row">
            <ProgressCircle size="24" aria-label="배치 요청 처리 중" />
            <Type variant="description">
              {browserAiStatus || "배치를 고민하고 있어요"}
            </Type>
          </div>
        )}
      </div>
      <ScrollFog
        placement={["left", "right"]}
        hideScrollBar
        className="assistant-suggestions"
      >
        <div
          className="assistant-suggestions-row"
          role="group"
          aria-label="요청 예시"
        >
          {(engine !== "rules" ? webGpuSuggestions : ruleSuggestions).map(
            (text) => (
              <Chip.Button
                key={text}
                variant="outlineWeak"
                size="small"
                disabled={busy}
                onClick={() => onSend(text)}
              >
                <Chip.Label>{text}</Chip.Label>
              </Chip.Button>
            )
          )}
        </div>
      </ScrollFog>
      <form className="assistant-form" onSubmit={submit}>
        <TextField
          size="medium"
          value={input}
          invalid={Boolean(input && error)}
          errorMessage={input ? error : undefined}
          description={`${input.length} / ${maxChatLength}자. 이모지는 여러 자로 계산될 수 있어요.`}
          onValueChange={({ value }) => onInputChange(value)}
        >
          <TextFieldTextarea
            ref={inputRef}
            aria-label="가구 배치 요청"
            maxLength={maxChatLength}
            placeholder="예: 소파 옆에 화분을 놓아줘"
            autoresize
            autoFocus={autoFocus}
            onKeyDown={handleKeyDown}
          />
        </TextField>
        <ActionButton
          type="submit"
          variant="neutralSolid"
          size="medium"
          layout="iconOnly"
          aria-label="요청 보내기"
          disabled={Boolean(error) || busy}
        >
          <Icon svg={<IconPaperplaneTiltedFill />} size="x5" />
        </ActionButton>
      </form>
    </div>
  )
}
