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
        assertThat(catalog).hasSize(24)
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
    void acceptsBedroomFurnitureForSaving() {
        for (String category : List.of("침대", "수납")) {
            ProjectInputLimits.furniture(List.of(
                    new FurnitureItem("placed", "침대".equals(category) ? "bed-linen" : "storage-open",
                            "가구", category, 3.0, 3.0, 90.0, "#BBCCDD")));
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
            for (String field : List.of("width", "depth", "height")) {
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

    private static String source() throws Exception {
        try (var input = FurnitureCatalogTest.class.getResourceAsStream("/contracts/furniture-catalog.json")) {
            if (input == null) throw new IllegalStateException("Missing packaged furniture catalog");
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
