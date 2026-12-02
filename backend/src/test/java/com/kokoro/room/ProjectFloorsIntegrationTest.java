package com.kokoro.room;

import com.kokoro.room.project.FloorPlanJobDispatcher;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@Timeout(30)
class ProjectFloorsIntegrationTest {
    @Container static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");
    @TempDir static Path storage;
    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("app.floor-plan-storage-root", () -> storage.toString());
    }
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @MockitoBean FloorPlanJobDispatcher dispatcher;

    @Test
    void oneFloorProjectsKeepTheirShapeWithoutFloors() throws Exception {
        String id = create();
        mvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("room", room(), "furniture", furniture("base-chair"), "expectedRevision", 0))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.floors").doesNotExist());
        JsonNode saved = read(id);
        assertFalse(saved.has("floors"));
        assertEquals("base-chair", saved.path("furniture").get(0).path("id").asText());
    }

    @Test
    void savesEveryFloorInOneRevisionAndKeepsThemAcrossOtherWrites() throws Exception {
        String id = create();
        JsonNode saved = json(saveFloors(id, 0, room(), furniture("base-chair"), twoFloors()));
        assertEquals(1, saved.path("revision").longValue());
        assertEquals("1층", saved.path("floors").get(0).path("name").asText());
        assertFalse(saved.path("floors").get(0).has("room"));
        assertFalse(saved.path("floors").get(0).has("furniture"));
        assertEquals("upper-chair", saved.path("floors").get(1).path("furniture").get(0).path("id").asText());
        assertEquals(2.4, saved.path("floors").get(1).path("elevation").doubleValue());

        mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("furniture", furniture("moved"), "expectedRevision", 1))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.floors[1].furniture[0].id").value("upper-chair"));
        JsonNode reread = read(id);
        assertEquals("moved", reread.path("furniture").get(0).path("id").asText());
        assertEquals(2, reread.path("floors").size());

        JsonNode copy = json(mvc.perform(post("/api/projects/{id}/duplicate", id)).andExpect(status().isCreated()).andReturn());
        assertEquals(reread.path("floors"), copy.path("floors"));
    }

    @Test
    void rejectsAStaleFloorWriteWithoutChangingAnything() throws Exception {
        String id = create();
        saveFloors(id, 0, room(), furniture("base-chair"), twoFloors());
        JsonNode before = read(id);
        MvcResult stale = saveFloors(id, 0, room(), List.of(), List.of(base()));
        assertEquals(409, stale.getResponse().getStatus());
        assertEquals(before, read(id));
    }

    @Test
    void validatesFloorsBeforeSaving() throws Exception {
        String id = create();
        saveFloors(id, 0, room(), furniture("base-chair"), twoFloors());
        JsonNode before = read(id);

        var baseWithData = new HashMap<>(base());
        baseWithData.put("furniture", List.of());
        var duplicate = new HashMap<>(upper());
        duplicate.put("id", "floor-1");
        var badRoom = new HashMap<>(upper());
        badRoom.put("room", Map.of("version", 2, "unit", "m", "wallHeight", 2.4,
                "bounds", Map.of("width", 4, "depth", 4), "outline", List.of(List.of(0, 0), List.of(1, 1)),
                "walls", List.of(), "openings", List.of()));
        var unknownItem = new HashMap<>(upper());
        var item = new HashMap<>(furniture("bad").get(0));
        item.put("catalogId", "missing-catalog");
        unknownItem.put("furniture", List.of(item));
        var blankName = new HashMap<>(upper());
        blankName.put("name", "  ");
        var tooLow = new HashMap<>(upper());
        tooLow.put("height", 0.1);

        List<List<Map<String, Object>>> cases = List.of(
                List.of(baseWithData, upper()), List.of(base(), duplicate), List.of(base(), badRoom),
                List.of(base(), unknownItem), List.of(base(), blankName), List.of(base(), tooLow), List.of());
        for (List<Map<String, Object>> floors : cases) {
            assertEquals(400, saveFloors(id, 1, room(), furniture("base-chair"), floors).getResponse().getStatus(),
                    floors.toString());
        }
        assertEquals(before, read(id));
    }

    @Test
    void appliesCommandsAndConfirmedProposalsToTheSelectedFloorOnly() throws Exception {
        String id = create();
        saveFloors(id, 0, room(), furniture("base-chair"), twoFloors());

        JsonNode added = json(mvc.perform(post("/api/projects/{id}/layout/commands", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("message", "침대 놓아줘", "expectedRevision", 1, "floorId", "floor-up"))))
                .andExpect(status().isOk()).andReturn());
        JsonNode upperFurniture = added.path("project").path("floors").get(1).path("furniture");
        assertEquals(2, upperFurniture.size());
        assertEquals("bed-linen", upperFurniture.get(1).path("catalogId").asText());
        assertEquals(1, added.path("project").path("furniture").size());

        String proposal = json(mvc.perform(post("/api/projects/{id}/layout/commands", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("message", "가구를 모두 비워줘", "floorId", "floor-up"))))
                .andExpect(status().isOk()).andReturn()).path("proposalId").asText();
        mvc.perform(post("/api/projects/{id}/layout/commands/confirm", id).contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("proposalId", proposal))))
                .andExpect(status().isOk());
        JsonNode cleared = read(id);
        assertEquals(0, cleared.path("floors").get(1).path("furniture").size());
        assertEquals("base-chair", cleared.path("furniture").get(0).path("id").asText());

        mvc.perform(post("/api/projects/{id}/layout/commands", id).contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("message", "침대 놓아줘", "floorId", "missing-floor"))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void createsAFilledProjectInOneRequest() throws Exception {
        var request = new HashMap<String, Object>();
        request.put("name", "템플릿 집");
        request.put("roomType", "거실");
        request.put("dimensions", Map.of("width", 6, "depth", 6, "height", 2.4));
        request.put("room", room());
        request.put("furniture", furniture("base-chair"));
        request.put("floors", twoFloors());
        JsonNode created = json(mvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                .content(body(request))).andExpect(status().isCreated()).andReturn());
        assertEquals(0, created.path("revision").longValue());
        JsonNode saved = read(created.path("id").asText());
        assertEquals("base-chair", saved.path("furniture").get(0).path("id").asText());
        assertEquals("upper-chair", saved.path("floors").get(1).path("furniture").get(0).path("id").asText());

        request.put("floors", List.of(base(), base()));
        mvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON).content(body(request)))
                .andExpect(status().isBadRequest());
    }

    private List<Map<String, Object>> twoFloors() throws Exception {
        return List.of(base(), upper());
    }

    private Map<String, Object> base() {
        return Map.of("id", "floor-1", "name", "1층", "elevation", 0, "height", 2.4);
    }

    private Map<String, Object> upper() throws Exception {
        return Map.of("id", "floor-up", "name", "2층", "elevation", 2.4, "height", 2.4,
                "room", room(), "furniture", furniture("upper-chair"));
    }

    private MvcResult saveFloors(String id, long revision, JsonNode room, List<Map<String, Object>> furniture,
                                 List<Map<String, Object>> floors) throws Exception {
        var request = new HashMap<String, Object>();
        request.put("room", room);
        request.put("furniture", new ArrayList<>(furniture));
        request.put("floors", floors);
        request.put("expectedRevision", revision);
        return mvc.perform(put("/api/projects/{id}/floors", id).contentType(MediaType.APPLICATION_JSON)
                .content(body(request))).andReturn();
    }

    private String body(Object value) {
        return mapper.writeValueAsString(value);
    }

    private List<Map<String, Object>> furniture(String id) {
        return List.of(Map.of("id", id, "catalogId", "chair-shell", "name", "의자", "category", "의자",
                "x", 3, "z", 3, "rotation", 0, "color", "#000000"));
    }

    private JsonNode room() throws Exception {
        try (var input = getClass().getResourceAsStream("/contracts/furniture-rotation.json")) {
            return mapper.readTree(input).path("motion").path("room");
        }
    }

    private String create() throws Exception {
        return json(mvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"층 검사\",\"roomType\":\"거실\",\"dimensions\":{\"width\":6,\"depth\":6,\"height\":2.4}}"))
                .andExpect(status().isCreated()).andReturn()).path("id").asText();
    }

    private JsonNode read(String id) throws Exception {
        return json(mvc.perform(get("/api/projects/{id}", id)).andExpect(status().isOk()).andReturn());
    }

    private JsonNode json(MvcResult result) throws Exception {
        return mapper.readTree(result.getResponse().getContentAsByteArray());
    }
}
