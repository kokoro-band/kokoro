package com.kokoro.room;

import com.kokoro.room.project.StarterHomeInitializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ProjectApiTest {
    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, "kokoro_api");
    }

    @Autowired MockMvc mockMvc;
    @Autowired tools.jackson.databind.ObjectMapper mapper;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;

    @Test
    @Transactional
    void createsAndReopensAnEmptyProjectOnAnInitialRoomOrRejectsTheWholeRequest() throws Exception {
        var source = mapper.readTree(mockMvc.perform(get("/api/projects/living-room-01"))
                .andReturn().getResponse().getContentAsByteArray());
        var payload = mapper.createObjectNode().put("name", "새 도면의 집").put("roomType", "주택");
        payload.set("dimensions", source.path("dimensions"));
        payload.set("room", source.path("room"));
        var response = mockMvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsBytes(payload)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.room.rooms", hasSize(10)))
                .andExpect(jsonPath("$.furniture", hasSize(0))).andReturn();
        var id = mapper.readTree(response.getResponse().getContentAsByteArray()).path("id").asString();
        mockMvc.perform(get("/api/projects/" + id)).andExpect(jsonPath("$.room.rooms", hasSize(10)));
        var count = jdbc.queryForObject("select count(*) from projects", Integer.class);
        payload.set("room", mapper.createObjectNode());
        mockMvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsBytes(payload)))
                .andExpect(status().isBadRequest());
        org.junit.jupiter.api.Assertions.assertEquals(count,
                jdbc.queryForObject("select count(*) from projects", Integer.class));
    }

    @Test
    void exposesHealthAndSampleProject() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.service").value("kokoro-remodel-api"));

        mockMvc.perform(get("/api/projects/living-room-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("성수동 단독주택"))
                .andExpect(jsonPath("$.room.rooms", hasSize(10)))
                .andExpect(jsonPath("$.furniture[?(@.catalogId == 'kitchen-sink-unit')]", hasSize(1)))
                .andExpect(jsonPath("$.furniture[?(@.catalogId == 'bath-compact-toilet')]", hasSize(1)))
                .andExpect(jsonPath("$.furniture[?(@.catalogId == 'rug-stripe')]", hasSize(1)))
                .andExpect(jsonPath("$.furniture", hasSize(13)))
                .andExpect(jsonPath("$.furniture[?(@.id == 'sofa-01')].rotation").value(contains(180.0)))
                .andExpect(jsonPath("$.room.rooms[?(@.name == '화장실')].floorFinish").value(contains("stone")))
                .andExpect(jsonPath("$.room.rooms[?(@.name == '현관')].floorFinish").value(contains("stone")))
                .andExpect(jsonPath("$.furniture[?(@.id == 'bed-01')].x").value(contains(1.49)))
                .andExpect(jsonPath("$.furniture[?(@.id == 'bed-01')].z").value(contains(4.67)))
                .andExpect(jsonPath("$.furniture[?(@.id == 'vanity-01')].z").value(contains(1.18)));
    }

    @Test
    @Transactional
    void savesChangesToTheFurnishedExampleAndCanReopenIt() throws Exception {
        var loaded = mockMvc.perform(get("/api/projects/living-room-01"))
                .andExpect(status().isOk()).andReturn();
        var project = mapper.readTree(loaded.getResponse().getContentAsByteArray());
        var room = project.path("room");
        for (var label : room.path("rooms")) {
            if ("현관".equals(label.path("name").asString())) {
                ((tools.jackson.databind.node.ObjectNode) label).put("floorFinish", "walnut");
            }
        }
        var update = mapper.createObjectNode();
        update.set("room", room);
        update.put("expectedRevision", project.path("revision").longValue());
        mockMvc.perform(put("/api/projects/living-room-01/room").contentType(MediaType.APPLICATION_JSON)
                        .content(update.toString()))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/projects/living-room-01"))
                .andExpect(jsonPath("$.room.rooms[?(@.name == '현관')].floorFinish").value(contains("walnut")))
                .andExpect(jsonPath("$.room.rooms[?(@.name == '화장실')].floorFinish").value(contains("stone")))
                .andExpect(jsonPath("$.furniture", hasSize(13)));
    }

    @Test
    @Transactional
    void restartingDoesNotRestoreAnExampleDeletedByItsOwner(@Autowired StarterHomeInitializer starter) throws Exception {
        mockMvc.perform(delete("/api/projects/living-room-01")).andExpect(status().isNoContent());
        mockMvc.perform(get("/api/projects/living-room-01")).andExpect(status().isNotFound());
        starter.ensureExample();
        mockMvc.perform(get("/api/projects/living-room-01")).andExpect(status().isNotFound());
    }

    @Test
    @Transactional
    void restartingPreservesAnEditedOrOlderExample(@Autowired StarterHomeInitializer starter) throws Exception {
        jdbc.update("UPDATE furniture_items SET rotation = 0 WHERE project_id = ? AND id = ?", "living-room-01", "sofa-01");
        jdbc.update("DELETE FROM furniture_items WHERE project_id = ? AND catalog_id = ?", "living-room-01", "rug-stripe");
        jdbc.update("UPDATE furniture_items SET x = ?, z = ? WHERE project_id = ? AND id = ?", 1.18, 4.22, "living-room-01", "bed-01");
        jdbc.update("UPDATE furniture_items SET z = ? WHERE project_id = ? AND id = ?", 0.74, "living-room-01", "vanity-01");
        starter.ensureExample();
        mockMvc.perform(get("/api/projects/living-room-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.furniture[?(@.id == 'sofa-01')].rotation").value(contains(0.0)));
        mockMvc.perform(post("/api/projects/living-room-01/duplicate"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.furniture", hasSize(12)))
                .andExpect(jsonPath("$.furniture[?(@.id == 'bed-01')].x").value(contains(1.18)))
                .andExpect(jsonPath("$.furniture[?(@.id == 'bed-01')].z").value(contains(4.22)))
                .andExpect(jsonPath("$.furniture[?(@.id == 'vanity-01')].z").value(contains(0.74)))
                .andExpect(jsonPath("$.furniture[?(@.catalogId == 'rug-stripe')]").isEmpty());
        jdbc.update("UPDATE projects SET name = ?, room = NULL WHERE id = ?", "내가 저장한 예전 거실", "living-room-01");
        jdbc.update("DELETE FROM furniture_items WHERE project_id = ? AND id IN (?, ?, ?)", "living-room-01", "sofa-01", "sink-01", "toilet-01");
        starter.ensureExample();
        mockMvc.perform(get("/api/projects/living-room-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("내가 저장한 예전 거실"))
                .andExpect(jsonPath("$.room").isEmpty())
                .andExpect(jsonPath("$.furniture", hasSize(9)))
                .andExpect(jsonPath("$.furniture[?(@.id == 'sofa-01')]").isEmpty());
    }

    @Test
    void createsProjectUploadsPlanAndAppliesChatCommand() throws Exception {
        String response = mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"우리 집","roomType":"거실","dimensions":{"width":5.2,"depth":4.1,"height":2.4}}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String id = response.split("\"id\":\"")[1].split("\"")[0];

        MockMultipartFile floorPlan = new MockMultipartFile(
                "file", "plan.pdf", "application/pdf", "%PDF-1.7\n".getBytes());
        String uploadResponse = mockMvc.perform(multipart("/api/projects/{id}/floor-plan", id).file(floorPlan))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.floorPlan.jobId").isNotEmpty())
                .andExpect(jsonPath("$.floorPlan.objectKey").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        String jobId = uploadResponse.split("\"jobId\":\"")[1].split("\"")[0];
        awaitReady(id, jobId);

        mockMvc.perform(post("/api/projects/{id}/layout/commands", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"창가에 식물과 소파를 배치해줘\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.appliedActions", hasSize(2)))
                .andExpect(jsonPath("$.project.furniture", hasSize(2)));
    }

    @Test
    void persistsFurnitureOrderAndCoordinatesInPostgres() throws Exception {
        String response = mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"저장 확인","roomType":"거실","dimensions":{"width":5.0,"depth":4.0,"height":2.4}}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String id = response.split("\"id\":\"")[1].split("\"")[0];

        mockMvc.perform(put("/api/projects/{id}/layout", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"furniture":[
                                  {"id":"first","catalogId":"sofa-cloud","name":"소파","category":"소파","x":1.6,"z":1.2,"rotation":15,"color":"#D8C8B8"},
                                  {"id":"second","catalogId":"plant-olive","name":"화분","category":"장식","x":3.9,"z":2.8,"rotation":0,"color":"#69805E"}
                                ]}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/projects/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.furniture", hasSize(2)))
                .andExpect(jsonPath("$.furniture[0].id").value("first"))
                .andExpect(jsonPath("$.furniture[0].x").value(1.6))
                .andExpect(jsonPath("$.furniture[1].id").value("second"));
    }

    @Test
    void savesAndReloadsCustomSizeFurniture() throws Exception {
        String response = mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"내 가구","roomType":"거실","dimensions":{"width":5.0,"depth":4.0,"height":2.4}}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String id = response.split("\"id\":\"")[1].split("\"")[0];

        mockMvc.perform(put("/api/projects/{id}/layout", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"furniture":[
                                  {"id":"fridge","catalogId":"custom-box","name":"냉장고","category":"기타","x":1.0,"z":1.0,"rotation":0,"color":"#F2F2F2",
                                   "size":{"width":0.5,"depth":0.56,"height":1.05}},
                                  {"id":"sofa","catalogId":"sofa-cloud","name":"소파","category":"소파","x":3.0,"z":2.8,"rotation":0,"color":"#D8C8B8"}
                                ]}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/projects/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.furniture[0].category").value("기타"))
                .andExpect(jsonPath("$.furniture[0].size.width").value(0.5))
                .andExpect(jsonPath("$.furniture[0].size.depth").value(0.56))
                .andExpect(jsonPath("$.furniture[0].size.height").value(1.05))
                .andExpect(jsonPath("$.furniture[1].size").doesNotExist());
    }

    @Test
    void rejectsCustomFurnitureWithoutSizeAndKeepsSavedLayout() throws Exception {
        mockMvc.perform(put("/api/projects/{id}/layout", "living-room-01")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"furniture":[{"id":"fridge","catalogId":"custom-box","name":"냉장고","category":"기타","x":1.0,"z":1.0,"rotation":0,"color":"#F2F2F2"}]}
                                """))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/projects/{id}", "living-room-01"))
                .andExpect(jsonPath("$.furniture[?(@.catalogId == 'custom-box')]").isEmpty());
    }

    @Test
    void savesAndReloadsBlenderBedAndStorage() throws Exception {
        var created = mockMvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"침실","roomType":"침실","dimensions":{"width":6,"depth":5,"height":2.4}}
                                """))
                .andExpect(status().isCreated()).andReturn();
        String id = mapper.readTree(created.getResponse().getContentAsByteArray()).path("id").asString();
        mockMvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"furniture":[
                                  {"id":"bed-1","catalogId":"bed-linen","name":"리넨 퀸 침대","category":"침대","x":2,"z":2,"rotation":90,"color":"#A8B39D"},
                                  {"id":"shelf-1","catalogId":"storage-open","name":"프레임 책장","category":"수납","x":5,"z":3,"rotation":0,"color":"#A88968"}
                                ]}
                                """))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/projects/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.furniture[0].catalogId").value("bed-linen"))
                .andExpect(jsonPath("$.furniture[0].rotation").value(90))
                .andExpect(jsonPath("$.furniture[0].x").value(2))
                .andExpect(jsonPath("$.furniture[1].category").value("수납"));
    }

    @Test
    void preservesRoomFinishesAndRejectsUnknownOrWrongSurfaceWithoutChangingStoredRoom() throws Exception {
        var created = mockMvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"마감 저장","roomType":"거실","dimensions":{"width":6,"depth":4,"height":2.4}}
                                """)).andExpect(status().isCreated()).andReturn();
        var id = mapper.readTree(created.getResponse().getContentAsString()).path("id").asString();
        try (var input = getClass().getResourceAsStream("/contracts/room-v2.json")) {
            var room = mapper.readTree(input).path("room");
            var label = (tools.jackson.databind.node.ObjectNode) room.path("rooms").get(0);
            label.put("floorFinish", "walnut").put("wallFinish", "sage").put("ceilingFinish", "ceiling-mist");
            var body = mapper.createObjectNode().set("room", room);
            mockMvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                            .content(mapper.writeValueAsString(body)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.room.rooms[0].floorFinish").value("walnut"))
                    .andExpect(jsonPath("$.room.rooms[0].ceilingFinish").value("ceiling-mist"));
            label.put("ceilingFinish", "walnut");
            mockMvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                            .content(mapper.writeValueAsString(body)))
                    .andExpect(status().isBadRequest());
            label.put("ceilingFinish", "ceiling-mist");
            for (String invalid : java.util.List.of("unregistered", "walnut")) {
                label.put("wallFinish", invalid);
                mockMvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                                .content(mapper.writeValueAsString(body)))
                        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_ROOM"));
            }
            mockMvc.perform(get("/api/projects/{id}", id)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.room.rooms[0].floorFinish").value("walnut"))
                    .andExpect(jsonPath("$.room.rooms[0].wallFinish").value("sage"))
                    .andExpect(jsonPath("$.revision").value(1));
        }
    }

    @Test
    void savesAndReloadsRoomModel() throws Exception {
        String response = mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"공간 저장","roomType":"거실","dimensions":{"width":6.0,"depth":4.0,"height":2.4}}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String id = response.split("\"id\":\"")[1].split("\"")[0];

        tools.jackson.databind.JsonNode expected;
        try (var fixture = getClass().getResourceAsStream("/contracts/room-v2.json")) {
            expected = mapper.readTree(fixture).path("room");
        }
        var roomRequest = mapper.createObjectNode().set("room", expected);
        String saved = mockMvc.perform(put("/api/projects/{id}/room", id)
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(roomRequest)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        // JSON numeric nodes may distinguish 0 from 0.0; compare through the public DTO.
        var expectedRoom = mapper.treeToValue(expected, com.kokoro.room.project.ProjectModels.RoomModel.class);
        org.junit.jupiter.api.Assertions.assertEquals(expectedRoom,
                mapper.treeToValue(mapper.readTree(saved).path("room"), com.kokoro.room.project.ProjectModels.RoomModel.class));
        assertRoom(id, expectedRoom);

        String beforeInvalid = mockMvc.perform(get("/api/projects/{id}", id))
                .andReturn().getResponse().getContentAsString();
        var invalidRoom = expected.deepCopy();
        ((tools.jackson.databind.node.ObjectNode) invalidRoom.path("openings").get(0)).put("wallId", "missing-wall");
        mockMvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(mapper.createObjectNode().set("room", invalidRoom))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_ROOM"))
                .andExpect(jsonPath("$.violations[0].path").value("openings[0].wallId"));
        String afterInvalid = mockMvc.perform(get("/api/projects/{id}", id))
                .andReturn().getResponse().getContentAsString();
        org.junit.jupiter.api.Assertions.assertEquals(mapper.readTree(beforeInvalid), mapper.readTree(afterInvalid));

        for (String invalid : java.util.List.of("[0]", "[0,0,0]", "[\"0\",0]", "{\"x\":0,\"z\":0}")) {
            var changed = expected.deepCopy();
            ((tools.jackson.databind.node.ArrayNode) changed.path("outline")).set(0, mapper.readTree(invalid));
            mockMvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                            .content(mapper.writeValueAsString(mapper.createObjectNode().set("room", changed))))
                    .andExpect(status().isBadRequest());
            assertRoom(id, expectedRoom);
        }

        // Simulate pre-contract data still stored as object coordinates in PostgreSQL.
        jdbc.update("UPDATE projects SET room = ?::jsonb WHERE id = ?", mapper.writeValueAsString(legacyCoordinates(expected)), id);
        assertRoom(id, expectedRoom);
    }

    private void assertRoom(String id, com.kokoro.room.project.ProjectModels.RoomModel expected) throws Exception {
        String result = mockMvc.perform(get("/api/projects/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.outline[0]").isArray())
                .andExpect(jsonPath("$.room.walls[0].a").isArray())
                .andExpect(jsonPath("$.room.rooms[0].polygon[0]").isArray())
                .andExpect(jsonPath("$.room.spawn").isArray())
                .andReturn().getResponse().getContentAsString();
        org.junit.jupiter.api.Assertions.assertEquals(expected,
                mapper.treeToValue(mapper.readTree(result).path("room"), com.kokoro.room.project.ProjectModels.RoomModel.class));
    }

    private tools.jackson.databind.JsonNode legacyCoordinates(tools.jackson.databind.JsonNode node) {
        if (node.isArray()) {
            if (node.size() == 2 && node.get(0).isNumber() && node.get(1).isNumber()) {
                return mapper.createObjectNode().set("x", node.get(0)).set("z", node.get(1));
            }
            var array = mapper.createArrayNode();
            node.forEach(value -> array.add(legacyCoordinates(value)));
            return array;
        }
        if (node.isObject()) {
            var object = mapper.createObjectNode();
            node.properties().forEach(entry -> object.set(entry.getKey(), legacyCoordinates(entry.getValue())));
            return object;
        }
        return node;
    }

    @Test
    void savesManualDraftWithOverlappingFurniture() throws Exception {
        String created = mockMvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"겹침 초안","roomType":"거실","dimensions":{"width":6,"depth":5,"height":2.4}}
                                """))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = mapper.readTree(created).path("id").asText();

        mockMvc.perform(put("/api/projects/{id}/layout", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"furniture":[
                                  {"id":"chair-1","catalogId":"chair-shell","name":"의자","category":"의자","x":2.9,"z":2.1,"rotation":45,"color":"#4A665A"},
                                  {"id":"chair-2","catalogId":"chair-shell","name":"의자","category":"의자","x":3.2,"z":2.1,"rotation":0,"color":"#4A665A"}
                                ]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.furniture", hasSize(2)));
    }

    @Test
    void startsStructureWithExistingInvalidFurnitureAndSavesRepairsIndividually() throws Exception {
        String created = mockMvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"배치 복구","roomType":"거실","dimensions":{"width":30,"depth":30,"height":2.4}}
                                """))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.furniture", hasSize(0)))
                .andReturn().getResponse().getContentAsString();
        String id = mapper.readTree(created).path("id").asText();
        var furniture = mapper.readTree("""
                [{"id":"a","catalogId":"chair-shell","name":"의자 A","category":"의자","x":15,"z":15,"rotation":0,"color":"#000000"},
                 {"id":"b","catalogId":"chair-shell","name":"의자 B","category":"의자","x":18,"z":18,"rotation":0,"color":"#000000"}]
                """);
        String layout = mapper.writeValueAsString(mapper.createObjectNode().set("furniture", furniture));
        mockMvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON).content(layout))
                .andExpect(status().isOk());
        tools.jackson.databind.JsonNode room;
        try (var fixture = getClass().getResourceAsStream("/contracts/room-v2.json")) {
            room = mapper.readTree(fixture).path("room");
        }
        mockMvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(mapper.createObjectNode().set("room", room))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.furniture", hasSize(2)))
                .andExpect(jsonPath("$.furniture[0].x").value(15))
                .andExpect(jsonPath("$.furniture[1].x").value(18));

        // Repair one axis while the other axis and another item are still outside.
        ((tools.jackson.databind.node.ObjectNode) furniture.get(0)).put("x", 1.5);
        layout = mapper.writeValueAsString(mapper.createObjectNode().set("furniture", furniture));
        mockMvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON).content(layout))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/projects/{id}", id))
                .andExpect(jsonPath("$.furniture[0].x").value(1.5))
                .andExpect(jsonPath("$.furniture[0].z").value(15))
                .andExpect(jsonPath("$.furniture[1].x").value(18));

        ((tools.jackson.databind.node.ObjectNode) furniture.get(0)).put("z", 1.0);
        ((tools.jackson.databind.node.ArrayNode) furniture).remove(1);
        mockMvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(mapper.createObjectNode().set("furniture", furniture))))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/projects/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.furniture", hasSize(1)))
                .andExpect(jsonPath("$.furniture[0].x").value(1.5))
                .andExpect(jsonPath("$.furniture[0].z").value(1.0));
        assertRoom(id, mapper.treeToValue(room, com.kokoro.room.project.ProjectModels.RoomModel.class));
    }

    @Test
    void manualDraftStillRejectsInvalidFurnitureDataWithoutChangingSavedState() throws Exception {
        String created = mockMvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"데이터 검증","roomType":"거실","dimensions":{"width":5,"depth":4,"height":2.4}}
                                """))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = mapper.readTree(created).path("id").asText();
        String valid = """
                {"id":"a","catalogId":"chair-shell","name":"의자","category":"의자","x":1,"z":1,"rotation":0,"color":"#000000"}
                """;
        for (String invalid : java.util.List.of(valid + "," + valid,
                valid.replace("chair-shell", "missing"), valid.replace("\"x\":1", "\"x\":null"),
                valid.replace("\"x\":1", "\"x\":1e309"))) {
            mockMvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                            .content("{\"furniture\":[" + invalid + "]}"))
                    .andExpect(status().isBadRequest());
            mockMvc.perform(get("/api/projects/{id}", id)).andExpect(jsonPath("$.furniture", hasSize(0)));
        }
    }

    private void awaitReady(String projectId, String jobId) throws Exception {
        for (int attempt = 0; attempt < 20; attempt++) {
            String response = mockMvc.perform(get("/api/projects/{projectId}/floor-plan/jobs/{jobId}", projectId, jobId))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();
            if (response.contains("\"status\":\"READY\"")) return;
            Thread.sleep(25);
        }
        throw new AssertionError("도면 변환 작업이 READY 상태가 되지 않았습니다.");
    }
}
