package com.kokoro.room.project;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** The packaged contract is the only source of placement dimensions. */
public final class FurnitureCatalog {
    private static final Set<String> CATEGORIES = Set.of("소파", "테이블", "의자", "장식", "침대", "수납", "기타");
    private static final Set<String> PLACEMENTS = Set.of("floor", "wall", "ceiling");

    private FurnitureCatalog() {}

    static boolean validCategory(String category) {
        return category != null && CATEGORIES.contains(category);
    }

    static boolean validVariantId(String id) {
        return id.length() <= 100 && id.matches("[a-z0-9]+(?:-[a-z0-9]+)*");
    }

    public static Map<String, Size> parse(String source) {
        JsonNode root = JsonMapper.builder().build().readTree(source);
        if (root == null || !root.isObject() || !root.path("version").isIntegralNumber()
                || root.path("version").intValue() != 1 || !"m".equals(root.path("unit").asString())
                || !"example".equals(root.path("priceKind").asString())
                || !"KRW".equals(root.path("currency").asString())
                || !root.path("items").isArray() || root.path("items").isEmpty()) {
            throw invalid("지원하지 않는 규격 형식입니다.");
        }
        Map<String, Size> result = new LinkedHashMap<>();
        for (JsonNode item : root.path("items")) {
            String id = text(item, "id");
            text(item, "name");
            text(item, "description");
            if (!id.matches("[a-z0-9]+(?:-[a-z0-9]+)*") || result.containsKey(id)) {
                throw invalid("중복되거나 잘못된 가구 ID: " + id);
            }
            if (!validCategory(text(item, "category"))
                    || !text(item, "color").matches("#[0-9a-fA-F]{6}")
                    || !item.path("price").isIntegralNumber() || !item.path("price").canConvertToLong()
                    || item.path("price").longValue() < 0 || item.path("price").longValue() > 9007199254740991L
                    || (item.has("modelUrl") && !text(item, "modelUrl").matches("/models/[a-z0-9-]+\\.glb"))) {
                throw invalid("표시 정보가 올바르지 않습니다: " + id);
            }
            if (item.has("height")) positive(item, "height");
            if (item.has("placement") && !PLACEMENTS.contains(text(item, "placement")))
                throw invalid("지원하지 않는 설치 위치: " + id);
            if (item.has("tags")) {
                if (!item.path("tags").isArray()) throw invalid("태그 목록이 필요합니다: " + id);
                for (JsonNode tag : item.path("tags")) {
                    if (!tag.isString() || tag.asString().isBlank()) throw invalid("비어 있는 태그: " + id);
                }
            }
            if (item.has("variants")) {
                if (!item.path("variants").isArray()) throw invalid("변형 목록이 필요합니다: " + id);
                var variantIds = new HashSet<String>();
                for (JsonNode variant : item.path("variants")) {
                    String variantId = text(variant, "id");
                    text(variant, "name");
                    if (!validVariantId(variantId) || !variantIds.add(variantId)
                            || !text(variant, "color").matches("#[0-9a-fA-F]{6}"))
                        throw invalid("변형 정보가 올바르지 않습니다: " + id);
                }
            }
            result.put(id, new Size(positive(item, "width"), positive(item, "depth")));
        }
        return Map.copyOf(result);
    }

    private static String text(JsonNode item, String field) {
        JsonNode value = item.path(field);
        if (!value.isString() || value.asString().isBlank()) throw invalid("필수 문자열: " + field);
        return value.asString();
    }

    private static double positive(JsonNode item, String field) {
        JsonNode value = item.path(field);
        if (!value.isNumber() || !Double.isFinite(value.doubleValue()) || value.doubleValue() <= 0) {
            throw invalid("양수 치수가 필요합니다: " + field);
        }
        return value.doubleValue();
    }

    private static IllegalArgumentException invalid(String message) {
        return new IllegalArgumentException("가구 규격: " + message);
    }

    public record Size(double width, double depth) {}
}
