import { describe, expect, it } from "vite-plus/test"
import { parseStartPrompt, recommendStart } from "./start-prompt"

describe("rule-based start", () => {
  it.each(["84㎡", "84m2", "84 m²", "84제곱미터"])(
    "reads %s as exclusive area",
    (area) => {
      expect(
        parseStartPrompt(`${area} 아파트 방3 우드 미드센추리 작업실`)
      ).toMatchObject({
        areaPyeong: 25.4,
        roomCount: "3개",
        propertyType: "아파트",
        styles: ["내추럴", "미드센추리모던"],
        space: "서재",
      })
    }
  )

  it("reads compact Korean terms and multiple household and style hints", () => {
    expect(
      parseStartPrompt(
        " 24평 신혼부부와 아이, 부모님이 함께 살 빌라 방 3개 고급 레트로 다이닝 "
      )
    ).toMatchObject({
      areaPyeong: 24,
      roomCount: "3개",
      styles: ["럭셔리", "빈티지"],
      households: [
        "신혼부부",
        "미취학 자녀가 있는 집",
        "부모님과 함께 사는 집",
      ],
      propertyType: "빌라 & 연립",
      space: "다이닝",
    })
    expect(parseStartPrompt("혼자 사는 원룸").roomCount).toBe("1개")
    expect(parseStartPrompt("투룸").roomCount).toBe("2개")
    expect(parseStartPrompt("쓰리룸").roomCount).toBe("3개")
    expect(parseStartPrompt("모던   아파트").tokens).toEqual(["모던", "아파트"])
  })

  it("ranks matching plans and templates and names the signals behind the result", () => {
    const parsed = parseStartPrompt("84㎡ 방3 아파트 모던 거실")
    const result = recommendStart(parsed)
    expect(result.planType?.code).toBe("84A")
    expect(result.templates).toHaveLength(3)
    expect(result.templates[0]).toMatchObject({
      space: "거실",
      propertyType: "아파트",
    })
    expect(result.explanation.join(" ")).toContain("84A")
    const unmapped = recommendStart(parseStartPrompt("   "))
    expect(unmapped.planType).toBeNull()
    expect(unmapped.templates).toHaveLength(3)
  })

  it.each([
    ["24평 아파트", "59A", "공급 24평"],
    ["34평 아파트 방3", "84A", "공급 34평"],
    ["전용 25평 아파트", "84A", "전용 25평"],
    ["84㎡ 아파트", "84A", "전용 84㎡"],
  ])(
    "reads %s the way Korean listings do: 평 as supply area unless 전용 is said",
    (prompt, code, basis) => {
      const result = recommendStart(parseStartPrompt(prompt))
      expect(result.planType?.code).toBe(code)
      expect(result.explanation.join(" ")).toContain(basis)
    }
  )
})
