export type UpdateTag = "새 기능" | "개선" | "수정"

export type UpdateEntry = {
  id: string
  date: string
  title: string
  tags: UpdateTag[]
  items: string[]
}

/**
 * Release notes, newest first. Written from merged pull requests so every line
 * describes something that shipped. Add a new entry at the top when a release
 * changes what people can do.
 */
export const updates: UpdateEntry[] = [
  {
    id: "2026-11-home-dashboard",
    date: "2026-11-18",
    title: "홈 화면과 프로젝트 관리",
    tags: ["새 기능", "개선"],
    items: [
      "홈에서 마지막 프로젝트를 이어서 열고 새 프로젝트를 시작할 수 있어요.",
      "여러 프로젝트를 검색하고 정렬하고 즐겨찾기와 폴더와 휴지통으로 정리해요.",
      "대표 평면 유형과 예제 템플릿과 규칙 기반 한 문장 추천으로 새 프로젝트를 시작해요.",
      "새로 만든 프로젝트는 기존 프로젝트를 덮어쓰지 않고 목록에 더해져요.",
      "사용 가이드와 업데이트 소식과 이 브라우저의 알림과 설정을 추가했어요.",
    ],
  },
  {
    id: "2026-10-midterm",
    date: "2026-10-31",
    title: "중간 발표 페이지",
    tags: ["새 기능"],
    items: ["공개 데모 주소에서 중간 발표 HTML을 볼 수 있어요."],
  },
  {
    id: "2026-10-plan-import-recovery",
    date: "2026-10-20",
    title: "도면 가져오기와 저장 복구",
    tags: ["수정"],
    items: [
      "도면 이미지를 가져올 때와 저장에 실패했을 때 작업을 잃지 않도록 보강했어요.",
    ],
  },
  {
    id: "2026-10-arrange-editing",
    date: "2026-10-13",
    title: "배치 편집과 AI 배치 확인",
    tags: ["새 기능", "수정"],
    items: [
      "방향키로 가구를 옮기고 벽과 다른 가구에 가볍게 붙여요.",
      "선택한 가구를 다른 방으로 옮기고 집 전체 보기에서도 가구를 추가해요.",
      "서버 모드에서 이 PC의 Ollama가 해석한 배치 제안을 확인한 뒤 적용해요.",
      "창문과 문을 기준으로 한 상대 위치 요청을 실제 가구와 창문에 맞춰요.",
      "AI 배치 대상을 지금 선택한 방으로 제한하고 그 방의 경고를 먼저 보여 줘요.",
      "가구 편집 중에도 휠과 핀치로 확대하고, 평면도의 빈 바닥을 눌러 방을 골라요.",
      "가구가 문을 지나 방 사이를 오갈 수 있고 실행 취소도 그 이동을 따라가요.",
      "모바일 선택 표시와 목록 보조 글자 대비와 미니맵 포커스 표시를 다듬었어요.",
      "로컬 프로젝트를 교체하기 전에 확인을 받아요.",
    ],
  },
  {
    id: "2026-10-command-review",
    date: "2026-10-08",
    title: "자연어 배치 확인 화면",
    tags: ["새 기능"],
    items: [
      "AI 배치에 쓴 문장을 배치 요청으로 바꾸고 적용 전에 확인 화면에서 살펴봐요.",
    ],
  },
  {
    id: "2026-10-vr-save",
    date: "2026-10-06",
    title: "VR에서 가구 옮기기 저장",
    tags: ["새 기능"],
    items: [
      "VR 헤드셋에서 옮기거나 돌린 가구가 프로젝트에 저장돼요.",
      "WebXR 사용 안내 문서를 추가했어요.",
    ],
  },
  {
    id: "2026-10-browser-ai",
    date: "2026-10-04",
    title: "브라우저 AI 배치",
    tags: ["새 기능"],
    items: [
      "로컬 데모에서 WebGPU로 이 기기에서 배치 요청을 해석하는 AI를 선택할 수 있어요.",
      "창문과 문을 기준으로 가구를 놓을 자리 후보를 계산해요.",
    ],
  },
  {
    id: "2026-09-server-saving",
    date: "2026-09-30",
    title: "서버 저장 안정화",
    tags: ["개선", "수정"],
    items: [
      "여러 곳에서 동시에 저장해도 프로젝트 버전으로 덮어쓰기를 막아요.",
      "가구 카탈로그를 서버 DB에 등록하고 출처를 조회해요.",
      "프로젝트를 지운 뒤 남은 도면 파일 정리를 실패하면 기록하고 다시 시도해요.",
    ],
  },
]
