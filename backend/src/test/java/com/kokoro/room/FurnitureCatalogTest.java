package com.kokoro.room;

import com.kokoro.room.project.FurnitureCatalog;
import com.kokoro.room.project.FurnitureCatalog.Size;
import com.kokoro.room.project.ProjectInputLimits;
import com.kokoro.room.project.ProjectModels.Dimensions;
import com.kokoro.room.project.ProjectModels.FurnitureItem;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class FurnitureCatalogTest {
    @Test
    void packagedCatalogPreservesEveryPlacementFootprint() throws Exception {
        var catalog = FurnitureCatalog.parse(source());
        assertThat(catalog).containsAllEntriesOf(Map.of(
                "sofa-cloud", new Size(2.2, 0.92), "sofa-moss", new Size(2.1, 0.95),
                "table-oak", new Size(1.25, 0.7), "table-white", new Size(1, 1),
                "chair-shell", new Size(0.65, 0.65), "chair-sand", new Size(0.65, 0.65),
                "plant-olive", new Size(0.55, 0.55), "lamp-arc", new Size(0.5, 0.5)));
        assertThat(catalog).hasSize(50)
                .containsEntry("rug-stripe", new Size(2.0, 1.4))
                .containsEntry("rug-round", new Size(1.4, 1.4))
                .containsEntry("storage-entry-shoe-cabinet", new Size(.64, .24))
                .containsEntry("chair-entry-shoe-bench", new Size(.76, .31))
                .containsEntry("storage-entry-coat-rack", new Size(.40, .40))
                .containsEntry("bed-single-storage", new Size(1.06, 2.04))
                .containsEntry("table-reading-nightstand", new Size(.40, .38))
                .containsEntry("decor-standing-mirror", new Size(.50, .40))
                .containsEntry("bath-slim-vanity", new Size(.55, .4))
                .containsEntry("bath-glass-shower", new Size(.8, .8))
                .containsEntry("air-floor-ac", new Size(.42, .32))
                .containsEntry("air-cylinder-purifier", new Size(.32, .32))
                .containsEntry("air-pedestal-fan", new Size(.40, .36))
                .containsEntry("laundry-drum-washer", new Size(.54, .55))
                .containsEntry("laundry-woven-basket", new Size(.4, .34))
                .containsEntry("laundry-drying-rack", new Size(1.24, .54))
                .containsEntry("kitchen-induction-base", new Size(.9, .6))
                .containsEntry("kitchen-fridge", new Size(.59, .62))
                .containsEntry("bath-compact-toilet", new Size(.38, .64))
                .containsEntry("kitchen-sink-unit", new Size(.88, .50))
                .containsEntry("ikea-10449909", new Size(.55, .55))
                .containsEntry("ikea-70353022", new Size(.98, .5))
                .containsEntry("ikea-90534003", new Size(.45, .45))
                .containsEntry("ikea-19240788", new Size(.68, .83))
                .containsEntry("ikea-70351886", new Size(.765, .39))
                .containsEntry("ikea-50351892", new Size(.765, .39))
                .containsEntry("bed-linen", new Size(1.65, 2.12))
                .containsEntry("storage-open", new Size(0.88, 0.33));
        var validator = TestFurnitureValidator.fromPackagedCatalog();
        catalog.forEach((id, size) -> {
            var boundary = new FurnitureItem(id, id, id, "의자", size.width() / 2, size.depth() / 2, 0.0, "#000000");
            validator.validate(new Dimensions(10, 10, 2.4), null, List.of(boundary));
            var outside = new FurnitureItem(id, id, id, "의자", size.width() / 2 - 0.01, size.depth() / 2, 0.0, "#000000");
            assertThatThrownBy(() -> validator.validate(new Dimensions(10, 10, 2.4), null, List.of(outside)))
                    .hasMessageContaining("방 경계");
        });
        assertThatThrownBy(() -> validator.validate(new Dimensions(10, 10, 2.4), null,
                List.of(new FurnitureItem("unknown", "unknown", "unknown", "의자", 2.0, 2.0, 0.0, "#000000"))))
                .hasMessageContaining("지원하지 않는 가구");
    }

    @Test
    void acceptsBedroomFurnitureAndFixturesForSaving() {
        var pieces = Map.of("침대", "bed-linen", "수납", "storage-open", "설비", "bath-compact-toilet");
        for (var entry : pieces.entrySet()) {
            ProjectInputLimits.furniture(List.of(
                    new FurnitureItem("placed", entry.getValue(),
                            "가구", entry.getKey(), 3.0, 3.0, 90.0, "#BBCCDD")));
        }
    }

    @Test
    void rejectsDuplicatesAndInvalidDimensions() throws Exception {
        var mapper = JsonMapper.builder().build();
        var root = mapper.readTree(source());
        var first = root.path("items").get(0);
        var duplicate = root.deepCopy();
        ((ArrayNode) duplicate.path("items")).add(first);
        assertThatThrownBy(() -> FurnitureCatalog.parse(duplicate.toString()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ID");
        for (String value : List.of("0", "-1", "null", "\"2\"")) {
            for (String field : List.of("width", "depth")) {
                var changed = root.deepCopy();
                ((ObjectNode) changed.path("items").get(0)).set(field, mapper.readTree(value));
                assertThatThrownBy(() -> FurnitureCatalog.parse(changed.toString()))
                        .isInstanceOf(IllegalArgumentException.class);
            }
        }
        for (String field : List.of("width", "depth")) {
            var overflow = root.deepCopy();
            ((ObjectNode) overflow.path("items").get(0)).put(field, Double.POSITIVE_INFINITY);
            assertThatThrownBy(() -> FurnitureCatalog.parse(
                    overflow.toString().replace("\"Infinity\"", "1e999")))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        for (String field : List.of("version", "unit", "currency", "priceKind")) {
            var changed = root.deepCopy();
            ((ObjectNode) changed).put(field, "unsupported");
            assertThatThrownBy(() -> FurnitureCatalog.parse(changed.toString()))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void rejectsDuplicateManufacturerArticlesAndInvalidRetailEvidence() throws Exception {
        var mapper = JsonMapper.builder().build();
        var root = (tools.jackson.databind.node.ObjectNode) mapper.readTree(source());
        var items = (tools.jackson.databind.node.ArrayNode) root.path("items");
        var shelf = (tools.jackson.databind.node.ObjectNode) items.valueStream()
                .filter(item -> "ikea-70351886".equals(item.path("id").asString()))
                .findFirst().orElseThrow().deepCopy();
        items.add(shelf.put("id", "duplicate-shelf"));
        assertThatThrownBy(() -> FurnitureCatalog.parse(root.toString())).hasMessageContaining("상품 번호");
        items.removeAll();
        items.add(shelf);
        var commerce = (tools.jackson.databind.node.ObjectNode) shelf.path("commerce");
        String observed = commerce.path("priceObservedOn").asString();
        commerce.put("priceObservedOn", "2026-02-31");
        assertThatThrownBy(() -> FurnitureCatalog.parse(root.toString())).hasMessageContaining("가격 확인일");
        commerce.put("priceObservedOn", observed);
        commerce.put("manufacturerUrl", "http://example.com/");
        assertThatThrownBy(() -> FurnitureCatalog.parse(root.toString())).hasMessageContaining("상품 페이지");
    }

    private static String source() throws Exception {
        try (var input = FurnitureCatalogTest.class.getResourceAsStream("/contracts/furniture-catalog.json")) {
            if (input == null) throw new IllegalStateException("Missing packaged furniture catalog");
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
