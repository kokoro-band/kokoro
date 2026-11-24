import { describe, expect, it } from "vite-plus/test"

import { formatCalendarDate, formatRelativeTime } from "./relative-time"

const now = new Date(2026, 10, 18, 15, 30)
const ago = (minutes: number) =>
  new Date(now.getTime() - minutes * 60_000).toISOString()

describe("formatRelativeTime", () => {
  it("says 방금 전 under a minute and for clock skew into the future", () => {
    expect(formatRelativeTime(ago(0.5), now)).toBe("방금 전")
    expect(formatRelativeTime(ago(-3), now)).toBe("방금 전")
  })

  it("counts minutes and hours within the same day", () => {
    expect(formatRelativeTime(ago(5), now)).toBe("5분 전")
    expect(formatRelativeTime(ago(59), now)).toBe("59분 전")
    expect(formatRelativeTime(ago(60 * 3), now)).toBe("3시간 전")
  })

  it("uses calendar days for 어제 and N일 전", () => {
    expect(
      formatRelativeTime(new Date(2026, 10, 17, 23, 50).toISOString(), now)
    ).toBe("어제")
    expect(
      formatRelativeTime(new Date(2026, 10, 15, 9, 0).toISOString(), now)
    ).toBe("3일 전")
    expect(
      formatRelativeTime(new Date(2026, 10, 12, 9, 0).toISOString(), now)
    ).toBe("6일 전")
  })

  it("falls back to a Korean date after a week", () => {
    expect(
      formatRelativeTime(new Date(2026, 10, 3, 9, 0).toISOString(), now)
    ).toBe("2026년 11월 3일")
  })

  it("returns an empty string for unreadable timestamps", () => {
    expect(formatRelativeTime("not a date", now)).toBe("")
    expect(formatCalendarDate("")).toBe("")
  })
})
