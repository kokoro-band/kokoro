const minute = 60_000
const hour = 60 * minute

function readDate(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function formatCalendarDate(iso: string) {
  const date = readDate(iso)
  if (!date) return ""
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`
}

export function formatRelativeTime(iso: string, now = new Date()) {
  const date = readDate(iso)
  if (!date) return ""
  const elapsed = now.getTime() - date.getTime()
  if (elapsed < minute) return "방금 전"
  if (elapsed < hour) return `${Math.floor(elapsed / minute)}분 전`
  const days = Math.round(
    (startOfDay(now).getTime() - startOfDay(date).getTime()) / (24 * hour)
  )
  if (days <= 0) return `${Math.floor(elapsed / hour)}시간 전`
  if (days === 1) return "어제"
  if (days < 7) return `${days}일 전`
  return formatCalendarDate(iso)
}
