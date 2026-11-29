package com.kokoro.room.project;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

final class FinishCatalog {
    private static final Set<String> KINDS = Set.of("floor", "wall");
    private static final Set<String> PATTERNS = Set.of("planks", "tiles", "herringbone", "noise");
    private static final Map<String, String> BY_ID = load();

    private FinishCatalog() {}

    static boolean supports(String id, String kind) {
        return id == null || kind.equals(BY_ID.get(id));
    }

    private static Map<String, String> load() {
        try (var input = FinishCatalog.class.getResourceAsStream("/contracts/finish-catalog.json")) {
            if (input == null) throw invalid();
            JsonNode root = JsonMapper.builder().build().readTree(input);
            if (root == null || !root.path("version").isIntegralNumber()
                    || root.path("version").intValue() != 1
                    || !"m2".equals(root.path("unit").asString())
                    || !"KRW".equals(root.path("currency").asString())
                    || !"example".equals(root.path("priceKind").asString())
                    || !root.path("items").isArray() || root.path("items").isEmpty()) {
                throw invalid();
            }
            var items = new HashMap<String, String>();
            for (JsonNode item : root.path("items")) {
                String id = item.path("id").asString("");
                String kind = item.path("kind").asString("");
                JsonNode price = item.path("price");
                JsonNode pattern = item.path("pattern");
                if (!item.path("id").isTextual() || !id.matches("[a-z0-9]+(?:-[a-z0-9]+)*")
                        || !KINDS.contains(kind) || items.putIfAbsent(id, kind) != null
                        || !nonBlankText(item.path("name"))
                        || (item.has("description") && !nonBlankText(item.path("description")))
                        || !item.path("color").asString("").matches("#[0-9a-fA-F]{6}")
                        || !unitNumber(item.path("roughness")) || !unitNumber(item.path("metalness"))
                        || !price.isIntegralNumber() || !price.canConvertToLong()
                        || price.longValue() < 0 || price.longValue() > 9_007_199_254_740_991L
                        || (!pattern.isMissingNode() && (!pattern.isObject()
                            || !PATTERNS.contains(pattern.path("type").asString(""))
                            || !pattern.path("scale").isNumber()
                            || !(pattern.path("scale").doubleValue() > 0)
                            || pattern.path("scale").doubleValue() > 20))) {
                    throw invalid();
                }
            }
            return Map.copyOf(items);
        } catch (IOException error) {
            throw new IllegalStateException("마감재 규격을 읽지 못했습니다.", error);
        }
    }

    private static boolean nonBlankText(JsonNode value) {
        return value.isTextual() && !value.asString().isBlank();
    }

    private static boolean unitNumber(JsonNode value) {
        return value.isNumber() && value.doubleValue() >= 0 && value.doubleValue() <= 1;
    }

    private static IllegalStateException invalid() {
        return new IllegalStateException("공통 마감재 규격이 올바르지 않습니다.");
    }
}
