package com.kokoro.room;

import com.kokoro.room.project.FloorPlanJobDispatcher;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Timeout(30)
class ProjectFloorsIntegrationTest {
    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, "kokoro_house_floors");
    }
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @MockitoBean FloorPlanJobDispatcher dispatcher;

    @Test
    void oneFloorProjectsKeepTheirShapeWithoutFloors() throws Exception {
        String id = create();
        mvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("room", room(), "expectedRevision", 0))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.floors").doesNotExist());
        JsonNode saved = read(id);
        assertFalse(saved.has("floors"));
        assertTrue(saved.path("furniture").isEmpty());
    }

    @Test
    void legacyFloorMovesKeepReflectionsAndExplicitFalseClearsOnlyOneAxis() throws Exception {
        String id = create();
        var mirror = new HashMap<>(furniture("mirrored").get(0));
        mirror.put("flipX", true);
        mirror.put("flipZ", true);
        var up = new HashMap<>(upper());
        up.put("furniture", List.of());
        assertEquals(200, saveFloors(id, 0, room(), List.of(mirror), List.of(base(), up)).getResponse().getStatus());
        var legacy = new HashMap<>(furniture("mirrored").get(0));
        up.put("furniture", List.of(legacy));
        assertEquals(200, saveFloors(id, 1, room(), List.of(), List.of(base(), up)).getResponse().getStatus());
        assertTrue(read(id).at("/floors/1/furniture/0/flipX").asBoolean());
        assertTrue(read(id).at("/floors/1/furniture/0/flipZ").asBoolean());
        legacy.put("flipX", false);
        assertEquals(200, saveFloors(id, 2, room(), List.of(), List.of(base(), up)).getResponse().getStatus());
        assertFalse(read(id).at("/floors/1/furniture/0/flipX").asBoolean());
        up.put("furniture", List.of());
        assertEquals(200, saveFloors(id, 3, room(), furniture("mirrored"), List.of(base(), up)).getResponse().getStatus());
        assertFalse(read(id).at("/furniture/0/flipX").asBoolean());
        assertTrue(read(id).at("/furniture/0/flipZ").asBoolean());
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
    void photoAppearanceSurvivesLayoutSaveFloorCopyMoveAndProjectReopen() throws Exception {
        String id = create();
        var photo = photoFurniture("chair-shell");
        mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("furniture", List.of(photo), "expectedRevision", 0))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.furniture[0].modelCatalogId").value("chair-shell"));
        assertEquals(mapper.valueToTree(photo), read(id).path("furniture").get(0));

        var upperWithCopy = new HashMap<>(upper());
        var copied = new HashMap<>(photo);
        copied.put("id", "upper-copy");
        upperWithCopy.put("furniture", List.of(copied));
        assertEquals(200, saveFloors(id, 1, room(), List.of(photo), List.of(base(), upperWithCopy)).getResponse().getStatus());
        assertEquals(mapper.valueToTree(copied), read(id).path("floors").get(1).path("furniture").get(0));

        photo.put("x", 4.0);
        upperWithCopy.put("furniture", List.of(copied, photo));
        assertEquals(200, saveFloors(id, 2, room(), List.of(), List.of(base(), upperWithCopy)).getResponse().getStatus());
        JsonNode moved = read(id);
        assertTrue(moved.path("furniture").isEmpty());
        assertEquals(mapper.valueToTree(photo), moved.path("floors").get(1).path("furniture").get(1));
        JsonNode copy = json(mvc.perform(post("/api/projects/{id}/duplicate", id))
                .andExpect(status().isCreated()).andReturn());
        assertEquals(moved.path("floors"), read(copy.path("id").asText()).path("floors"));
    }

    @Test
    void rejectsInvalidPhotoAppearancesWithoutSavingThem() throws Exception {
        String id = create();
        for (String model : List.of("https://example.com/model.glb", "sofa-cloud", "missing-chair")) {
            mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                            .content(body(Map.of("furniture", List.of(photoFurniture(model))))))
                    .andExpect(status().isBadRequest());
        }
        var ordinary = new HashMap<>(furniture("chair").get(0));
        ordinary.put("modelCatalogId", "chair-shell");
        mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("furniture", List.of(ordinary)))))
                .andExpect(status().isBadRequest());
        var upperWithMismatch = new HashMap<>(upper());
        upperWithMismatch.put("furniture", List.of(photoFurniture("sofa-cloud")));
        assertEquals(400, saveFloors(id, 0, room(), List.of(), List.of(base(), upperWithMismatch)).getResponse().getStatus());
        assertTrue(read(id).path("furniture").isEmpty());
        assertFalse(read(id).has("floors"));
    }

    @Test
    void readsLegacyAndRetiredPhotoModelsAsCustomBoxesAndAllowsAnotherSave() throws Exception {
        String id = create();
        var photo = photoFurniture("chair-shell");
        var upperWithPhoto = new HashMap<>(upper());
        upperWithPhoto.put("furniture", List.of(photo));
        assertEquals(200, saveFloors(id, 0, room(), List.of(photo), List.of(base(), upperWithPhoto)).getResponse().getStatus());

        jdbc.update("UPDATE furniture_items SET model_catalog_id = 'retired-chair' WHERE project_id = ?", id);
        jdbc.update("""
                UPDATE projects SET floors = jsonb_set(floors, '{1,furniture,0,modelCatalogId}', '"retired-chair"')
                WHERE id = ?
                """, id);

        photo.remove("modelCatalogId");
        JsonNode fallback = read(id);
        assertEquals(mapper.valueToTree(photo), fallback.path("furniture").get(0));
        assertEquals(mapper.valueToTree(photo), fallback.path("floors").get(1).path("furniture").get(0));

        assertEquals(200, saveFloors(id, 1, room(), List.of(photo), List.of(base(), upperWithPhoto)).getResponse().getStatus());
        JsonNode saved = read(id);
        assertFalse(saved.path("furniture").get(0).has("modelCatalogId"));
        assertFalse(saved.path("floors").get(1).path("furniture").get(0).has("modelCatalogId"));
    }

    private Map<String, Object> photoFurniture(String model) {
        var item = new HashMap<>(furniture("photo-chair").get(0));
        item.put("catalogId", "custom-box");
        item.put("x", 3.0);
        item.put("z", 3.0);
        item.put("rotation", 0.0);
        item.put("name", "사진 의자");
        item.put("size", Map.of("width", 0.61, "depth", 0.54, "height", 0.88));
        item.put("modelCatalogId", model);
        return item;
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
                        .content(body(Map.of("message", "의자 놓아줘", "expectedRevision", 1, "floorId", "floor-up"))))
                .andExpect(status().isOk()).andReturn());
        JsonNode upperFurniture = added.path("project").path("floors").get(1).path("furniture");
        assertEquals(2, upperFurniture.size());
        assertEquals("chair-shell", upperFurniture.get(1).path("catalogId").asText());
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
                        .content(body(Map.of("message", "의자 놓아줘", "floorId", "missing-floor"))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void editingOnlyTheUpperLayoutAndRoomKeepsTheGroundFloor() throws Exception {
        String id = create();
        saveFloors(id, 0, room(), furniture("base-chair"), twoFloors());
        JsonNode before = read(id);
        var changedRoom = (tools.jackson.databind.node.ObjectNode) room();
        changedRoom.put("wallHeight", 3.1);
        mvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("floorId", "floor-up", "room", changedRoom, "expectedRevision", 1))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.floors[1].room.wallHeight").value(3.1));
        mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("floorId", "floor-up", "furniture", furniture("new-upper"), "expectedRevision", 2))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.floors[1].furniture[0].id").value("new-upper"));
        JsonNode after = read(id);
        assertEquals(before.path("room"), after.path("room"));
        assertEquals(before.path("furniture"), after.path("furniture"));
        assertEquals(before.path("floors").get(0), after.path("floors").get(0));
    }

    @Test
    void addingAFloorPreservesAnUntouchedOriginalV16UpperFloor() throws Exception {
        String id = create();
        List<Map<String, Object>> original = twoFloors();
        jdbc.update("UPDATE projects SET floors = ?::jsonb WHERE id = ?", body(original), id);
        var three = new ArrayList<>(original);
        three.add(Map.of("id", "third", "name", "다락", "height", 2.4, "elevation", 4.8));
        var saved = json(saveFloors(id, 0, room(), furniture("base-chair"), three));
        assertEquals(mapper.valueToTree(original.get(1)), saved.path("floors").get(1));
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
