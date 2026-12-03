package com.kokoro.room.project;

import org.springframework.context.annotation.DependsOn;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

/** Seeds the reviewed catalog and its source information. */
@Repository
@DependsOn("flyway")
public class FurnitureRegistry {
    private final ObjectMapper mapper;
    private final JsonNode catalog;
    /** Callers only read these nodes; never mutate them. */
    private final Map<String, JsonNode> items;
    private final int sourceAssetCount;

    public FurnitureRegistry(JdbcTemplate jdbc, ObjectMapper mapper, TransactionTemplate transactions) {
        this.mapper = mapper;
        catalog = resource("furniture-catalog.json");
        FurnitureCatalog.parse(catalog.toString());
        JsonNode sources = resource("furniture-source-assets.json");
        for (JsonNode item : catalog.path("items")) {
            JsonNode provenance = item.path("provenance");
            boolean exampleWithSource = "example".equals(provenance.path("dimensionKind").asString())
                    && "example".equals(provenance.path("priceKind").asString());
            if (!hasKnownOrigin(item, sources) || (!item.has("commerce") && !exampleWithSource)) {
                throw new IllegalStateException("가구 출처를 검증하지 못했습니다: " + item.path("id").asString());
            }
        }
        transactions.executeWithoutResult(status -> {
            jdbc.batchUpdate("""
                    INSERT INTO furniture_source_assets(asset_name, payload) VALUES (?, ?::jsonb)
                    ON CONFLICT (asset_name) DO UPDATE SET payload = EXCLUDED.payload
                    WHERE furniture_source_assets.payload IS DISTINCT FROM EXCLUDED.payload
                    """, rows(sources, "assetName"));
            jdbc.batchUpdate("""
                    INSERT INTO furniture_catalog(id, payload) VALUES (?, ?::jsonb)
                    ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload
                    WHERE furniture_catalog.payload IS DISTINCT FROM EXCLUDED.payload
                    """, rows(catalog, "id"));
        });
        // Rows only change at startup, so serve them from memory. The planner looks items up thousands of times per request.
        var loaded = new LinkedHashMap<String, JsonNode>();
        jdbc.query("SELECT id, payload::text FROM furniture_catalog ORDER BY id",
                rs -> { loaded.put(rs.getString(1), mapper.readTree(rs.getString(2))); });
        items = Collections.unmodifiableMap(loaded);
        sourceAssetCount = jdbc.queryForObject("SELECT COUNT(*) FROM furniture_source_assets", Integer.class);
    }

    private static List<Object[]> rows(JsonNode contract, String key) {
        var rows = new ArrayList<Object[]>();
        for (JsonNode row : contract.path("items")) rows.add(new Object[] {row.path(key).asString(), row.toString()});
        return rows;
    }

    private static boolean hasKnownOrigin(JsonNode item, JsonNode sources) {
        var origin = item.path("provenance");
        if (origin.has("kind")) {
            String filename = item.path("id").asString() + ".glb";
            return "kokoro-blender".equals(origin.path("kind").asString())
                    && filename.equals(origin.path("modelAsset").asString())
                    && ("/models/" + filename).equals(item.path("modelUrl").asString())
                    && origin.path("modelSha256").isString()
                    && origin.path("modelSha256").asString().matches("[0-9a-f]{64}");
        }
        if (!"CC0-1.0".equals(origin.path("license").asString())) return false;
        for (var asset : sources.path("items")) {
            if (asset.path("assetName").equals(origin.path("modelAsset"))
                    && asset.path("sha256").equals(origin.path("modelSha256"))) return true;
        }
        return false;
    }

    public Map<String, Object> catalog() {
        return Map.of("version", 1, "unit", "m", "dimensionKind", catalog.path("dimensionKind"), "priceKind", catalog.path("priceKind"),
                "currency", "KRW", "source", catalog.path("source"), "items", List.copyOf(items.values()),
                "sourceAssetCount", sourceAssetCount);
    }

    public JsonNode require(String id) {
        JsonNode item = items.get(id);
        if (item == null) throw new ResponseStatusException(BAD_REQUEST, "지원하지 않는 가구입니다: " + id);
        return item;
    }

    private JsonNode resource(String name) {
        try (var input = FurnitureRegistry.class.getResourceAsStream("/contracts/" + name)) {
            if (input == null) throw new IllegalStateException("가구 계약 파일이 없습니다: " + name);
            return mapper.readTree(new String(input.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException error) {
            throw new IllegalStateException("가구 계약 파일을 읽지 못했습니다.", error);
        }
    }
}
