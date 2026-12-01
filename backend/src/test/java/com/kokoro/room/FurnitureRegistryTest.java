package com.kokoro.room;

import com.kokoro.room.project.FurnitureRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class FurnitureRegistryTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("kokoro").withUsername("kokoro").withPassword("kokoro");

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mvc;
    @Autowired FurnitureRegistry registry;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    @Autowired TransactionTemplate transactions;

    @Test
    void exposesTheExpandedCollectionAndTheirSourceInventory() throws Exception {
        mvc.perform(get("/api/furniture-catalog"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(32)))
                .andExpect(jsonPath("$.sourceAssetCount").value(140))
                .andExpect(jsonPath("$.priceKind").value("mixed"))
                .andExpect(jsonPath("$.dimensionKind").value("mixed"))
                .andExpect(jsonPath("$.source.license").value("CC0-1.0"));
        for (var item : registry.items()) {
            var origin = item.path("provenance");
            if ("kokoro-blender".equals(origin.path("kind").asString())) {
                var glb = Path.of("../frontend/public/models", origin.path("modelAsset").asString());
                var digest = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(glb));
                assertThat(HexFormat.of().formatHex(digest)).isEqualTo(origin.path("modelSha256").asString());
            }
            assertThat(item.path("name").asString()).isNotBlank();
            assertThat(item.path("width").doubleValue()).isPositive();
            assertThat(item.path("depth").doubleValue()).isPositive();
            assertThat(item.path("provenance").path("modelSha256").asString()).hasSize(64);
            assertThat(origin.path("priceKind").asString()).isEqualTo(item.has("commerce") ? "retail-snapshot" : "example");
            assertThat(origin.path("dimensionKind").asString()).isEqualTo(item.has("commerce") ? "manufacturer" : "example");
        }
        var chair = registry.require("ikea-19240788");
        assertThat(chair.at("/commerce/articleNumber").asString()).isEqualTo("192.407.88");
        assertThat(chair.at("/commerce/height").doubleValue()).isEqualTo(1);
        assertThat(chair.path("price").intValue()).isEqualTo(99900);
        var shelf = registry.require("ikea-70351886");
        assertThat(shelf.at("/commerce/articleNumber").asString()).isEqualTo("703.518.86");
        assertThat(shelf.at("/commerce/height").doubleValue()).isEqualTo(.765);
        assertThat(shelf.at("/commerce/offers/0/url").asString()).isEqualTo("https://store.ohou.se/goods/2275205");
        assertThatThrownBy(() -> registry.require("invented-sofa")).hasMessageContaining("지원하지 않는 가구");
    }

    @Test
    void reloadUsesPersistedRowsWithoutDuplicatingOrChangingImportTimestamps() {
        var before = jdbc.queryForList("SELECT id, payload::text, imported_at FROM furniture_catalog ORDER BY id");
        var reloaded = new FurnitureRegistry(jdbc, mapper, transactions);
        assertThat(reloaded.items()).isEqualTo(registry.items());
        assertThat(jdbc.queryForList("SELECT id, payload::text, imported_at FROM furniture_catalog ORDER BY id"))
                .isEqualTo(before);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM furniture_source_assets", Integer.class)).isEqualTo(140);
    }
}
