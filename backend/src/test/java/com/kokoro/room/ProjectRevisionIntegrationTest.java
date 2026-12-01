package com.kokoro.room;

import com.kokoro.room.project.FloorPlanJobCoordinator;
import com.kokoro.room.project.FloorPlanJobDispatcher;
import com.kokoro.room.project.FloorPlanJobRecovery;
import com.kokoro.room.project.ProjectModels.RoomModel;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.nio.file.Path;
import java.sql.DriverManager;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doAnswer;

@SpringBootTest
@AutoConfigureMockMvc
@Timeout(30)
class ProjectRevisionIntegrationTest {
    @TempDir static Path storage;
    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, "project_revision");
        registry.add("app.floor-plan-storage-root", () -> storage.toString());
    }
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @MockitoSpyBean JdbcTemplate jdbc;
    @Autowired FloorPlanJobCoordinator coordinator;
    @Autowired FloorPlanJobRecovery recovery;
    @MockitoBean FloorPlanJobDispatcher dispatcher;

    @Test
    void creationAndLegacyWritesExposeIncreasingRevision() throws Exception {
        String id = create();
        assertRevision(read(id), 0);
        assertRevision(json(layout(id, Map.of("furniture", furniture("a")))), 1);
        assertRevision(json(layout(id, Map.of("furniture", furniture("a")))), 2);
        JsonNode listed = json(mvc.perform(get("/api/projects")).andExpect(status().isOk()).andReturn());
        for (JsonNode project : listed) if (project.path("id").asText().equals(id)) assertRevision(project, 2);
    }

    @Test
    void mirrorsRoundTripSurviveLegacyWritesAndRespectLock() throws Exception {
        String id = create();
        var chair = new java.util.HashMap<>(furniture("chair").get(0));
        chair.put("flipX", true);
        chair.put("flipZ", true);
        chair.put("variantId", "forest");
        assertEquals(200, layout(id, Map.of("furniture", List.of(chair))).getResponse().getStatus());
        assertTrue(read(id).at("/furniture/0/flipX").asBoolean());
        var legacy = furniture("chair").get(0);
        assertEquals(200, layout(id, Map.of("furniture", List.of(legacy))).getResponse().getStatus());
        assertTrue(read(id).at("/furniture/0/flipZ").asBoolean());
        assertEquals(Map.of("flip_x", true, "flip_z", true), jdbc.queryForMap(
                "SELECT flip_x, flip_z FROM furniture_items WHERE project_id = ?", id));
        chair.put("flipX", false);
        chair.put("locked", true);
        assertEquals(200, layout(id, Map.of("furniture", List.of(chair))).getResponse().getStatus());
        assertFalse(read(id).at("/furniture/0/flipX").asBoolean());
        assertEquals(200, layout(id, Map.of("furniture", List.of(legacy))).getResponse().getStatus());
        chair.put("flipZ", false);
        assertEquals(400, layout(id, Map.of("furniture", List.of(chair))).getResponse().getStatus());
        assertTrue(read(id).at("/furniture/0/flipZ").asBoolean());
    }

    @Test
    void editsPreserveOriginalRoomFinishAndStoredUpperFloors() throws Exception {
        String id = create();
        layout(id, Map.of("furniture", furniture("original-chair")));
        jdbc.execute("ALTER TABLE furniture_items ADD COLUMN IF NOT EXISTS locked boolean, ADD COLUMN IF NOT EXISTS variant_id varchar(100)");
        jdbc.update("UPDATE furniture_items SET locked = true, variant_id = 'original-color' WHERE project_id = ?", id);
        String label = """
                [{"name":"거실","polygon":[[0,0],[4,0],[4,4]],"finish":{"floor":"walnut-plank"}}]
                """;
        ObjectNode upperRoom = (ObjectNode) room();
        upperRoom.set("rooms", mapper.readTree(label.replace("walnut-plank", "white-marble")));
        String upper = mapper.writeValueAsString(List.of(
                Map.of("id", "floor-1", "name", "1층", "elevation", 0, "height", 2.4),
                Map.of("id", "floor-2", "name", "2층", "elevation", 2.4, "height", 2.4,
                        "room", upperRoom, "furniture", furniture("upstairs-chair"))));
        jdbc.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS floors jsonb");
        jdbc.update("UPDATE projects SET room = jsonb_set(?::jsonb, '{rooms}', ?::jsonb), floors = ?::jsonb WHERE id = ?",
                room().toString(), label, upper, id);
        var opened = (ObjectNode) read(id).path("room");
        assertEquals("walnut-plank", opened.at("/rooms/0/finish/floor").asText());
        ((ObjectNode) opened.at("/rooms/0")).put("wallFinish", "sage");
        mvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("room", opened, "expectedRevision", 1))))
                .andExpect(status().isOk());
        assertEquals(opened, read(id).path("room"));
        assertEquals(Map.of("locked", true, "variant_id", "original-color"), jdbc.queryForMap(
                "SELECT locked, variant_id FROM furniture_items WHERE project_id = ? AND id = 'original-chair'", id));
        assertEquals(mapper.readTree(upper), mapper.readTree(jdbc.queryForObject(
                "SELECT floors::text FROM projects WHERE id = ?", String.class, id)));
        ((ObjectNode) opened.at("/rooms/0/finish")).put("wall", "walnut-plank");
        mvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("room", opened, "expectedRevision", 2))))
                .andExpect(status().isBadRequest());
        assertEquals("walnut-plank", read(id).at("/room/rooms/0/finish/floor").asText());
    }

    @Test
    void duplicatesAllStoredFloorsAndFurnitureOptionsIndependently() throws Exception {
        String id = create();
        layout(id, Map.of("furniture", furniture("locked-chair")));
        jdbc.update("UPDATE projects SET floors = ?::jsonb WHERE id = ?",
                """
                [{"id":"base","name":"1층","elevation":0,"height":2.4},
                 {"id":"upper","name":"2층","elevation":2.4,"height":2.4,
                  "room":{"rooms":[{"name":"침실","finish":{"floor":"walnut-plank"}}]},
                  "furniture":[{"id":"upper-chair","locked":true,"variantId":"source-walnut"}]}]
                """, id);
        jdbc.update("UPDATE furniture_items SET locked = true, variant_id = 'source-walnut' WHERE project_id = ?", id);
        var copy = json(duplicate(id, Map.of("name","다층 사본")).andExpect(status().isCreated()).andReturn());
        String copyId = copy.path("id").asString();
        assertEquals("walnut-plank", copy.at("/floors/1/room/rooms/0/finish/floor").asText());
        assertEquals(read(id).path("floors"), copy.path("floors"));
        var edited = new java.util.HashMap<>(furniture("locked-chair").get(0));
        edited.put("locked", false);
        assertEquals(200, layout(copyId, Map.of("furniture", List.of(edited))).getResponse().getStatus());
        assertEquals(copy.path("floors"), read(copyId).path("floors"));
        assertTrue(read(id).at("/furniture/0/locked").asBoolean());
        assertEquals(jdbc.queryForObject("SELECT floors::text FROM projects WHERE id=?", String.class, id),
                jdbc.queryForObject("SELECT floors::text FROM projects WHERE id=?", String.class, copyId));
        assertEquals("source-walnut", copy.at("/furniture/0/variantId").asText());
        assertTrue(copy.at("/furniture/0/locked").asBoolean());
        rename(copyId, Map.of("name", "사본 편집")).andExpect(status().isOk());
        assertEquals("버전 검사", read(id).path("name").asText());
    }

    @Test
    void oldClientCanEditAnotherItemWithoutClearingOptionsButCannotMoveOrRemoveALockedItem() throws Exception {
        String id = create();
        var chair = furniture("locked-chair").get(0);
        var neighbor = new java.util.HashMap<>(furniture("neighbor").get(0));
        layout(id, Map.of("furniture", List.of(chair, neighbor)));
        jdbc.update("UPDATE furniture_items SET locked = true, variant_id = 'source-walnut' WHERE project_id = ? AND id = 'locked-chair'", id);
        neighbor.put("x", 4);
        var saved = layout(id, Map.of("furniture", List.of(chair, neighbor), "expectedRevision",1));
        assertEquals(200, saved.getResponse().getStatus());
        assertEquals("source-walnut", read(id).at("/furniture/0/variantId").asText());
        assertTrue(read(id).at("/furniture/0/locked").asBoolean());
        for (var field : List.of("x", "z", "rotation")) {
            var moved = new java.util.HashMap<>(chair);
            moved.put(field, 9);
            assertEquals(400, layout(id, Map.of("furniture", List.of(moved, neighbor), "expectedRevision",2)).getResponse().getStatus());
        }
        assertEquals(400, layout(id, Map.of("furniture", List.of(neighbor), "expectedRevision",2)).getResponse().getStatus());
        assertRevision(read(id), 2);
        var unlocked = new java.util.HashMap<>(chair);
        unlocked.put("locked", false);
        assertEquals(200, layout(id, Map.of("furniture", List.of(unlocked, neighbor), "expectedRevision",2)).getResponse().getStatus());
        assertEquals(200, layout(id, Map.of("furniture", List.of(neighbor), "expectedRevision",3)).getResponse().getStatus());
    }

    @Test
    void refusesMalformedFurnitureOptionBeforeSavingIt() throws Exception {
        String id = create();
        for (String invalid : List.of("not a variant", "x".repeat(101))) {
            var item = new java.util.HashMap<>(furniture("chair").get(0));
            item.put("variantId", invalid);
            assertEquals(400, layout(id, Map.of("furniture", List.of(item))).getResponse().getStatus());
        }
        assertRevision(read(id), 0);
    }

    @Test
    void renameUpdatesRevisionAndRecentOrderAndRejectsInvalidChanges() throws Exception {
        String id = create();
        JsonNode before = read(id);
        String other = create();
        JsonNode renamed = json(rename(id, Map.of("name", "온 가족 거실", "expectedRevision", 0))
                .andExpect(status().isOk()).andReturn());
        assertEquals("온 가족 거실", renamed.path("name").asString());
        assertRevision(renamed, 1);
        assertTrue(java.time.Instant.parse(renamed.path("updatedAt").asString())
                .isAfter(java.time.Instant.parse(before.path("updatedAt").asString())));
        assertEquals(renamed, read(id));
        mvc.perform(get("/api/projects")).andExpect(jsonPath("$[0].id").value(id))
                .andExpect(jsonPath("$[1].id").value(other));
        rename(id, Map.of("name", "충돌", "expectedRevision", 0)).andExpect(status().isConflict());
        rename(id, Map.of("name", "다른 이름", "expectedRevision", -1)).andExpect(status().isBadRequest());
        for (String invalid : List.of("   ", "가".repeat(1025))) {
            rename(id, Map.of("name", invalid)).andExpect(status().isBadRequest());
            duplicate(id, Map.of("name", invalid)).andExpect(status().isBadRequest());
        }
        assertEquals(renamed, read(id));
        assertRevision(json(rename(id, Map.of("name", "두 번째 이름"))
                .andExpect(status().isOk()).andReturn()), 2);
    }

    @Test
    void copyHasIndependentLayoutAndNoFloorPlanAndPreservesStoredRoomProperties() throws Exception {
        String id = create();
        mvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("room", room())))).andExpect(status().isOk());
        var measured = Map.of("id", "photo-cabinet", "catalogId", "custom-box", "name", "수납장", "category", "기타",
                "x", 2, "z", 2, "rotation", 0, "color", "#F2F2F2",
                "size", Map.of("width", 0.5, "depth", 0.55, "height", 1.05));
        var layoutItems = List.of(furniture("my-chair").get(0), measured);
        assertEquals(200, layout(id, Map.of("furniture", layoutItems)).getResponse().getStatus());
        String jobId = upload(id);
        // A server reading an older model must preserve room finishes already in the database.
        jdbc.update("""
                UPDATE projects SET room = jsonb_set(room, '{rooms}',
                  '[{"name":"거실","polygon":[[0,0],[4,0],[4,4]],"floorFinish":"walnut","wallFinish":"sage"}]')
                WHERE id = ?
                """, id);
        rename(id, Map.of("name", "거실 원안")).andExpect(status().isOk());
        JsonNode original = read(id);
        JsonNode copy = json(duplicate(id, Map.of("name", "가구 배치안 B"))
                .andExpect(status().isCreated()).andReturn());
        String copyId = copy.path("id").asString();
        assertNotEquals(id, copyId);
        assertEquals("가구 배치안 B", copy.path("name").asString());
        assertRevision(copy, 0);
        for (String field : List.of("dimensions", "roomType", "room", "furniture")) {
            assertEquals(original.get(field), copy.get(field));
        }
        assertEquals(copy, read(copyId));
        assertEquals("EMPTY", copy.path("floorPlan").path("status").asString());
        assertEquals("", copy.path("floorPlan").path("fileName").asString());
        assertTrue(copy.path("floorPlan").path("jobId").isNull());
        mvc.perform(get("/api/projects/{id}/floor-plan/jobs/{job}", copyId, jobId)).andExpect(status().isNotFound());
        for (String projectId : List.of(id, copyId)) {
            assertEquals("walnut", jdbc.queryForObject(
                    "SELECT room #>> '{rooms,0,floorFinish}' FROM projects WHERE id = ?", String.class, projectId));
        }
        assertEquals(200, layout(copyId, Map.of("furniture", List.of())).getResponse().getStatus());
        assertEquals(original, read(id));
    }

    @Test
    void defaultCopyNameStaysWithinTheUtf16LimitWithoutSplittingAnEmoji() throws Exception {
        String id = create();
        String prefix = "가".repeat(1020);
        rename(id, Map.of("name", prefix + "🏠끝끝")).andExpect(status().isOk());
        mvc.perform(post("/api/projects/{id}/duplicate", id))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.name").value(prefix + " 사본"));
        rename(id, Map.of("name", "안방")).andExpect(status().isOk());
        duplicate(id, Map.of()).andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("안방 사본"));
    }

    private ResultActions rename(String id, Map<String, ?> body) throws Exception {
        return mvc.perform(patch("/api/projects/{id}", id).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(body)));
    }

    private ResultActions duplicate(String id, Map<String, ?> body) throws Exception {
        return mvc.perform(post("/api/projects/{id}/duplicate", id).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(body)));
    }

    @Test
    void staleLayoutRoomAndCommandPreserveEveryField() throws Exception {
        String id = create();
        assertEquals(200, layout(id, Map.of("furniture", furniture("a"), "expectedRevision", 0)).getResponse().getStatus());
        JsonNode before = read(id);
        assertEquals(409, layout(id, Map.of("furniture", List.of(), "expectedRevision", 0)).getResponse().getStatus());
        mvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("room", room(), "expectedRevision", 0))))
                .andExpect(status().isConflict());
        mvc.perform(post("/api/projects/{id}/layout/commands", id).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"의자를 90도 회전해줘\",\"expectedRevision\":0}"))
                .andExpect(status().isConflict());
        assertEquals(before, read(id));
    }

    @Test
    void matchingCommandAdvancesRevisionAndInvalidInputDoesNot() throws Exception {
        String id = create();
        layout(id, Map.of("furniture", furniture("a")));
        var changed = json(mvc.perform(post("/api/projects/{id}/layout/commands", id)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"message\":\"의자를 90도 회전해줘\",\"expectedRevision\":1}"))
                .andExpect(status().isOk()).andReturn());
        assertRevision(changed.path("project"), 2);
        JsonNode before = read(id);
        assertEquals(400, layout(id, Map.of("furniture", List.of(), "expectedRevision", -1)).getResponse().getStatus());
        assertEquals(400, layout(id, Map.of("furniture", List.of(Map.of("id", "bad")), "expectedRevision", 2)).getResponse().getStatus());
        assertEquals(before, read(id));
    }

    @Test
    void simultaneousSameVersionSavesHaveExactlyOneWinner() throws Exception {
        String id = create();
        List<Integer> statuses = race(
                () -> layout(id, Map.of("furniture", furniture("a"), "expectedRevision", 0)).getResponse().getStatus(),
                () -> layout(id, Map.of("furniture", furniture("b"), "expectedRevision", 0)).getResponse().getStatus());
        assertEquals(List.of(200, 409), statuses.stream().sorted().toList());
        assertRevision(read(id), 1);
        assertEquals(1, read(id).path("furniture").size());
    }

    @Test
    void concurrentLegacyRoomAndLayoutKeepBothChanges() throws Exception {
        String id = create();
        List<Integer> statuses = race(
                () -> layout(id, Map.of("furniture", furniture("a"))).getResponse().getStatus(),
                () -> mvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("room", room())))).andReturn().getResponse().getStatus());
        assertEquals(List.of(200, 200), statuses);
        JsonNode saved = read(id);
        assertRevision(saved, 2);
        assertEquals(mapper.treeToValue(room(), RoomModel.class), mapper.treeToValue(saved.path("room"), RoomModel.class));
        assertEquals(25.25, saved.path("furniture").get(0).path("rotation").doubleValue());
    }

    @Test
    void restoringContentAndTimestampDoesNotMakeOldProposalValid() throws Exception {
        String id = create();
        layout(id, Map.of("furniture", furniture("a")));
        String proposal = propose(id);
        layout(id, Map.of("furniture", furniture("b")));
        layout(id, Map.of("furniture", furniture("a")));
        // Deliberately equalize timestamps to prove that time is not the concurrency token.
        jdbc.update("UPDATE projects SET updated_at=(SELECT base_updated_at FROM layout_proposals WHERE proposal_id=?) WHERE id=?", proposal, id);
        JsonNode before = read(id);
        mvc.perform(post("/api/projects/{id}/layout/commands/confirm", id).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("proposalId", proposal)))).andExpect(status().isConflict());
        assertEquals(before, read(id));
        assertNull(jdbc.queryForObject("SELECT consumed_at FROM layout_proposals WHERE proposal_id=?", Object.class, proposal));
    }

    @Test
    void simultaneousConfirmConsumesOnceWithoutSecondRevision() throws Exception {
        String id = create();
        layout(id, Map.of("furniture", furniture("a")));
        String proposal = propose(id);
        Callable<Integer> confirm = () -> mvc.perform(post("/api/projects/{id}/layout/commands/confirm", id)
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("proposalId", proposal))))
                .andReturn().getResponse().getStatus();
        assertEquals(List.of(200, 200), race(confirm, confirm));
        assertRevision(read(id), 2);
        assertEquals(0, read(id).path("furniture").size());
    }

    @Test
    void oldProposalWithoutVersionFailsClosed() throws Exception {
        String id = create();
        // An old server inserts no base_revision. This remains a valid DB insert after migration.
        jdbc.update("INSERT INTO layout_proposals(proposal_id,project_id,owner_id,base_updated_at,commands,created_at,expires_at) SELECT 'legacy-'||id,id,owner_id,updated_at,'[{\"type\":\"CLEAR\"}]',now(),now()+interval '5 minutes' FROM projects WHERE id=?", id);
        mvc.perform(post("/api/projects/{id}/layout/commands/confirm", id).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("proposalId", "legacy-" + id)))).andExpect(status().isConflict());
    }

    @Test
    void floorPlanTransitionsAdvanceVersionAndOldJobsCannotChangeNewWork() throws Exception {
        String id = create();
        String job = upload(id);
        assertRevision(read(id), 1);
        assertTrue(coordinator.markProcessing(id, job, 25));
        assertRevision(read(id), 2);
        layout(id, Map.of("furniture", furniture("a")));
        assertTrue(coordinator.markReady(id, job));
        assertRevision(read(id), 4);
        JsonNode ready = read(id);
        assertFalse(coordinator.markProcessing(id, job, 10));
        assertEquals(ready, read(id));
        String next = upload(id);
        JsonNode before = read(id);
        assertFalse(coordinator.fail(id, job, "OLD", "old"));
        assertEquals(before, read(id));
        recovery.run(new DefaultApplicationArguments());
        assertRevision(read(id), 6);
        assertEquals("FAILED", read(id).path("floorPlan").path("status").asText());
        assertEquals("FAILED", jdbc.queryForObject("SELECT status FROM floor_plan_jobs WHERE job_id=?", String.class, next));
        assertEquals("READY", jdbc.queryForObject("SELECT status FROM floor_plan_jobs WHERE job_id=?", String.class, job));
        assertEquals(25.25, read(id).path("furniture").get(0).path("rotation").doubleValue());
        JsonNode failed = read(id);
        recovery.run(new DefaultApplicationArguments());
        assertEquals(failed, read(id));
    }

    @Test
    void migrationFromV8PreservesDataAndDoesNotInventProposalVersion() throws Exception {
        String schema = "revision_legacy";
        String url = SharedPostgres.jdbcUrl("project_revision");
        Flyway.configure().dataSource(url, SharedPostgres.username(), SharedPostgres.password())
                .schemas(schema).defaultSchema(schema).target("8").load().migrate();
        try (var connection = DriverManager.getConnection(url, SharedPostgres.username(), SharedPostgres.password())) {
            connection.setSchema(schema);
            try (var statement = connection.createStatement()) {
                statement.executeUpdate("INSERT INTO projects(id,owner_id,name,room_type,width,depth,height,updated_at) VALUES ('old','local-user','이전','거실',6,6,2.4,now())");
                statement.executeUpdate("INSERT INTO furniture_items(project_id,id,catalog_id,name,category,x,z,rotation,color,item_order) VALUES ('old','chair','chair-shell','의자','의자',3,3,25.25,'#000000',0)");
                statement.executeUpdate("INSERT INTO layout_proposals(proposal_id,project_id,owner_id,base_updated_at,commands,created_at,expires_at) VALUES ('old-proposal','old','local-user',now(),'[]',now(),now()+interval '5 minutes')");
                Flyway.configure().dataSource(url, SharedPostgres.username(), SharedPostgres.password())
                        .schemas(schema).defaultSchema(schema).load().migrate();
                try (var columns = connection.getMetaData().getColumns(null, schema, "projects", "revision")) {
                    assertTrue(columns.next(), "V9 must add the project revision column");
                }
                try (var rows = statement.executeQuery("SELECT p.revision,f.rotation,l.base_revision FROM projects p JOIN furniture_items f ON f.project_id=p.id JOIN layout_proposals l ON l.project_id=p.id")) {
                    assertTrue(rows.next());
                    assertEquals(0, rows.getLong(1));
                    assertEquals(25.25, rows.getDouble(2));
                    assertNull(rows.getObject(3));
                }
            }
        }
    }

    @Test
    void recoveryDoesNotFailAnUploadStartedAfterItsLockedSnapshot() throws Exception {
        String oldId = create();
        String oldJob = upload(oldId);
        String newId = create();
        var executor = Executors.newSingleThreadExecutor();
        try (var blocker = DriverManager.getConnection(SharedPostgres.jdbcUrl("project_revision"), SharedPostgres.username(), SharedPostgres.password())) {
            blocker.setAutoCommit(false);
            try (var statement = blocker.prepareStatement("SELECT id FROM projects WHERE id=? FOR UPDATE")) {
                statement.setString(1, oldId);
                statement.executeQuery().close();
            }
            int blockerPid;
            try (var statement = blocker.createStatement(); var rows = statement.executeQuery("SELECT pg_backend_pid()")) {
                assertTrue(rows.next()); blockerPid = rows.getInt(1);
            }
            var recovering = executor.submit(() -> recovery.run(new DefaultApplicationArguments()));
            try {
                // Wait for an observed database lock, not an arbitrary delay or a retry of the operation.
                await().atMost(Duration.ofSeconds(10)).until(() -> Boolean.TRUE.equals(jdbc.queryForObject(
                        "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE ?=ANY(pg_blocking_pids(pid)))", Boolean.class, blockerPid)));
                String newJob = upload(newId);
                blocker.commit();
                recovering.get(10, TimeUnit.SECONDS);
                assertEquals("FAILED", jdbc.queryForObject("SELECT status FROM floor_plan_jobs WHERE job_id=?", String.class, oldJob));
                assertEquals("PROCESSING", jdbc.queryForObject("SELECT status FROM floor_plan_jobs WHERE job_id=?", String.class, newJob));
                assertEquals("PROCESSING", read(newId).path("floorPlan").path("status").asText());
                assertRevision(read(newId), 1);
                assertRevision(read(oldId), 2);
            } finally { blocker.rollback(); }
        } finally { executor.shutdownNow(); }
    }

    @Test
    void legacyProcessingProjectWithoutJobIdCanRecoverAndUploadAgain() throws Exception {
        String id = create();
        // V2 introduced nullable job IDs without backfilling older PROCESSING rows.
        jdbc.update("UPDATE projects SET floor_plan_status='PROCESSING',floor_plan_job_id=NULL WHERE id=?", id);
        recovery.run(new DefaultApplicationArguments());
        assertEquals("FAILED", read(id).path("floorPlan").path("status").asText());
        assertRevision(read(id), 1);
        assertFalse(upload(id).isBlank());
        assertRevision(read(id), 2);
    }

    @Test
    void recoveryDoesNotRewriteTerminalJobHistoryFromInconsistentLegacyProject() throws Exception {
        String id = create();
        String job = upload(id);
        assertTrue(coordinator.markReady(id, job));
        Map<String, Object> terminal = jdbc.queryForMap("SELECT * FROM floor_plan_jobs WHERE job_id=?", job);
        jdbc.update("UPDATE projects SET floor_plan_status='PROCESSING' WHERE id=?", id);
        recovery.run(new DefaultApplicationArguments());
        assertEquals(terminal, jdbc.queryForMap("SELECT * FROM floor_plan_jobs WHERE job_id=?", job));
        assertEquals("FAILED", read(id).path("floorPlan").path("status").asText());
        assertRevision(read(id), 3);
    }

    @Test
    void databaseFailureRollsBackRevisionAndFurnitureReplacement() throws Exception {
        String id = create();
        layout(id, Map.of("furniture", furniture("a")));
        JsonNode before = read(id);
        // Simulate a storage failure after UPDATE projects but before the furniture replacement commits.
        jdbc.execute("CREATE FUNCTION reject_revision_test_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id='storage-failure' THEN RAISE EXCEPTION 'test storage failure'; END IF; RETURN NEW; END $$");
        jdbc.execute("CREATE TRIGGER revision_test_insert BEFORE INSERT ON furniture_items FOR EACH ROW EXECUTE FUNCTION reject_revision_test_insert()");
        try {
            try {
                assertEquals(500, layout(id, Map.of("furniture", furniture("storage-failure"), "expectedRevision", 1)).getResponse().getStatus());
            } catch (jakarta.servlet.ServletException exception) {
                assertInstanceOf(org.springframework.dao.DataAccessException.class, exception.getCause());
            }
            assertEquals(before, read(id));
        } finally {
            jdbc.execute("DROP TRIGGER revision_test_insert ON furniture_items");
            jdbc.execute("DROP FUNCTION reject_revision_test_insert()");
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void readsDoNotMixOldRevisionWithNewFurniture(boolean list) throws Exception {
        String id = create();
        layout(id, Map.of("furniture", furniture("a")));
        var selectedProject = new CountDownLatch(1);
        var writerFinished = new CountDownLatch(1);
        var intercepted = new AtomicBoolean();
        org.mockito.stubbing.Answer<Object> pauseAfterProjectRead = invocation -> {
            Object rows = invocation.callRealMethod();
            String sql = invocation.getArgument(0);
            if (sql.contains("FROM projects") && !sql.contains("FOR UPDATE") && intercepted.compareAndSet(false, true)) {
                selectedProject.countDown();
                assertTrue(writerFinished.await(10, TimeUnit.SECONDS));
            }
            return rows;
        };
        String queryKey = list ? "local-user" : id;
        doAnswer(pauseAfterProjectRead).when(jdbc).query(anyString(), any(RowMapper.class), eq(queryKey));
        var executor = Executors.newSingleThreadExecutor();
        try {
            var reading = executor.submit(() -> json(mvc.perform(get(list ? "/api/projects" : "/api/projects/" + id))
                    .andExpect(status().isOk()).andReturn()));
            assertTrue(selectedProject.await(10, TimeUnit.SECONDS));
            assertEquals(200, layout(id, Map.of("furniture", furniture("b"), "expectedRevision", 1)).getResponse().getStatus());
            writerFinished.countDown();
            JsonNode response = reading.get(10, TimeUnit.SECONDS);
            JsonNode snapshot = response;
            if (list) {
                snapshot = null;
                for (JsonNode project : response) if (project.path("id").asText().equals(id)) snapshot = project;
                assertNotNull(snapshot);
            }
            assertRevision(snapshot, 1);
            assertEquals("a", snapshot.path("furniture").get(0).path("id").asText());
            assertRevision(read(id), 2);
            assertEquals("b", read(id).path("furniture").get(0).path("id").asText());
        } finally { writerFinished.countDown(); executor.shutdownNow(); }
    }

    private List<Integer> race(Callable<Integer> first, Callable<Integer> second) throws Exception {
        var pool = Executors.newFixedThreadPool(2);
        var ready = new CountDownLatch(2);
        var start = new CountDownLatch(1);
        try {
            var tasks = List.of(first, second).stream().map(action -> pool.submit(() -> {
                ready.countDown();
                assertTrue(start.await(10, TimeUnit.SECONDS));
                return action.call();
            })).toList();
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            return List.of(tasks.get(0).get(15, TimeUnit.SECONDS), tasks.get(1).get(15, TimeUnit.SECONDS));
        } finally { start.countDown(); pool.shutdownNow(); }
    }
    private String upload(String id) throws Exception {
        var file = new MockMultipartFile("file", "plan.pdf", "application/pdf", "%PDF-1.7\n".getBytes());
        return json(mvc.perform(multipart("/api/projects/{id}/floor-plan", id).file(file))
                .andExpect(status().isOk()).andReturn()).path("floorPlan").path("jobId").asText();
    }
    private String propose(String id) throws Exception {
        return json(mvc.perform(post("/api/projects/{id}/layout/commands", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"message\":\"가구를 모두 비워줘\"}")).andExpect(status().isOk()).andReturn()).path("proposalId").asText();
    }
    private List<Map<String, Object>> furniture(String id) {
        return List.of(Map.of("id", id, "catalogId", "chair-shell", "name", "의자", "category", "의자",
                "x", 3, "z", 3, "rotation", 25.25, "color", "#000000"));
    }
    private JsonNode room() throws Exception {
        try (var input = getClass().getResourceAsStream("/contracts/furniture-rotation.json")) {
            return mapper.readTree(input).path("motion").path("room");
        }
    }
    private MvcResult layout(String id, Map<String, ?> body) throws Exception {
        return mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(body))).andReturn();
    }
    private String create() throws Exception {
        return json(mvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"버전 검사\",\"roomType\":\"거실\",\"dimensions\":{\"width\":6,\"depth\":6,\"height\":2.4}}"))
                .andExpect(status().isCreated()).andReturn()).path("id").asText();
    }
    private JsonNode read(String id) throws Exception {
        return json(mvc.perform(get("/api/projects/{id}", id)).andExpect(status().isOk()).andReturn());
    }
    private JsonNode json(MvcResult result) { return mapper.readTree(result.getResponse().getContentAsByteArray()); }
    private void assertRevision(JsonNode project, long expected) {
        assertTrue(project.path("revision").isIntegralNumber(), "revision must be present in responses");
        assertEquals(expected, project.path("revision").longValue());
    }
}
