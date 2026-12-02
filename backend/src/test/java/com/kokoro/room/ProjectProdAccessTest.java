package com.kokoro.room;

import com.kokoro.room.project.FloorPlanJobDispatcher;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "spring.security.oauth2.resourceserver.jwt.issuer-uri=https://issuer.example.test")
@AutoConfigureMockMvc
@ActiveProfiles("prod")
class ProjectProdAccessTest {
    @TempDir static Path storage;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, "prod_access");
        registry.add("app.floor-plan-storage-root", () -> storage.toString());
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean JwtDecoder decoder;
    @MockitoBean FloorPlanJobDispatcher dispatcher;

    private static final String INTENT = "{\"intent\":{\"version\":1,\"intents\":[{\"type\":\"REMOVE\",\"targetQuery\":\"의자\"}]}}";

    @Test
    void anonymousRequestsAreRejectedInsteadOfFallingBackToLocalUser() throws Exception {
        String id = createProject("alice");

        mvc.perform(get("/api/projects")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/projects/{id}", id)).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"furniture\":[]}")).andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/projects/{id}", id)).andExpect(status().isUnauthorized());
        mvc.perform(patch("/api/projects/{id}", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"새 이름\"}")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/projects/{id}/duplicate", id)).andExpect(status().isUnauthorized());

        mvc.perform(get("/api/projects/{id}", id).with(user("alice"))).andExpect(status().isOk());
    }

    @Test
    void otherUsersCannotReadChangeOrDeleteAndProjectSurvives() throws Exception {
        String id = createProject("alice");
        String otherId = createProject("local-user");

        mvc.perform(get("/api/projects/{id}", id).with(user("bob"))).andExpect(status().isNotFound());
        mvc.perform(put("/api/projects/{id}/layout", id).with(user("bob")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"furniture\":[]}")).andExpect(status().isNotFound());
        mvc.perform(delete("/api/projects/{id}", id).with(user("bob"))).andExpect(status().isNotFound());

        mvc.perform(get("/api/projects/{id}", id).with(user("alice"))).andExpect(status().isOk());
        mvc.perform(get("/api/projects/{id}", otherId).with(user("alice"))).andExpect(status().isNotFound());
        mvc.perform(get("/api/projects").with(user("alice")))
                .andExpect(jsonPath("$[*].id", hasItem(id)))
                .andExpect(jsonPath("$[*].id", not(hasItem(otherId))));
    }

    @Test
    void renameAndCopyRequireTheOwnerAndNeverExposeForeignProjects() throws Exception {
        String id = createProject("owner");
        for (String inaccessible : List.of(id, "missing-project")) {
            mvc.perform(patch("/api/projects/{id}", inaccessible).with(user("someone-else"))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"새 이름\"}")).andExpect(status().isNotFound());
            mvc.perform(post("/api/projects/{id}/duplicate", inaccessible).with(user("someone-else")))
                    .andExpect(status().isNotFound());
        }
        mvc.perform(patch("/api/projects/{id}", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"새 이름\"}")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/projects/{id}/duplicate", id)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/projects/{id}", id).with(user("owner"))).andExpect(jsonPath("$.revision").value(0));
        mvc.perform(get("/api/projects").with(user("someone-else"))).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void allowedFrontendCanPreflightARename() throws Exception {
        mvc.perform(options("/api/projects/any")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "PATCH")
                        .header("Access-Control-Request-Headers", "authorization, content-type"))
                .andExpect(status().isOk()).andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                .andExpect(header().string("Access-Control-Allow-Methods", containsString("PATCH")));
    }

    @Test
    void furnitureCatalogRequiresALoginAndListsTheSharedItems() throws Exception {
        mvc.perform(get("/api/furniture-catalog")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/furniture-catalog").with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].id", hasItem("ikea-70351886")));
    }

    @Test
    void onlyOwnerCanReadFloorPlanJobAndStoragePathsAreNeverExposed() throws Exception {
        String projectId = createProject("alice");
        mvc.perform(multipart("/api/projects/{id}/floor-plan", projectId)
                        .file(new MockMultipartFile("file", "bad.txt", "text/plain", "invalid".getBytes()))
                        .with(user("bob")))
                .andExpect(status().isNotFound());
        var file = new MockMultipartFile("file", "plan.pdf", "application/pdf", "%PDF-1.7\n".getBytes());
        String upload = mvc.perform(multipart("/api/projects/{id}/floor-plan", projectId)
                        .file(file).with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.floorPlan.objectKey").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        String jobId = mapper.readTree(upload).path("floorPlan").path("jobId").asString();
        String path = "/api/projects/{projectId}/floor-plan/jobs/{jobId}";

        mvc.perform(get(path, projectId, jobId).with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jobId").value(jobId))
                .andExpect(jsonPath("$.objectKey").doesNotExist());
        mvc.perform(get(path, projectId, jobId).with(user("bob")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.objectKey").doesNotExist());
        mvc.perform(get(path, projectId, jobId)).andExpect(status().isUnauthorized());

        String secondProject = createProject("alice");
        mvc.perform(get(path, secondProject, jobId).with(user("alice")))
                .andExpect(status().isNotFound());
        mvc.perform(get(path, "missing-project", jobId).with(user("alice")))
                .andExpect(status().isNotFound());
    }

    @Test
    void onlyTheOwnerCanProposeAndConfirmLayoutIntentsAndAnonymousIsRejected() throws Exception {
        String id = createProject("alice");
        mvc.perform(put("/api/projects/{id}/layout", id).with(user("alice")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"furniture\":[{\"id\":\"chair-a\",\"catalogId\":\"chair-shell\",\"name\":\"셸 체어\",\"category\":\"의자\",\"x\":1.0,\"z\":1.0,\"rotation\":0,\"color\":\"#4A665A\"}]}"))
                .andExpect(status().isOk());

        mvc.perform(post("/api/projects/{id}/layout/intents", id).contentType(MediaType.APPLICATION_JSON).content(INTENT))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/projects/{id}/layout/intents", id).with(user("bob"))
                        .contentType(MediaType.APPLICATION_JSON).content(INTENT))
                .andExpect(status().isNotFound());

        String proposal = mvc.perform(post("/api/projects/{id}/layout/intents", id).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON).content(INTENT))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String proposalId = mapper.readTree(proposal).path("proposalId").asString();
        String confirm = "{\"proposalId\":\"" + proposalId + "\"}";

        mvc.perform(post("/api/projects/{id}/layout/commands/confirm", id).with(user("bob"))
                        .contentType(MediaType.APPLICATION_JSON).content(confirm))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/projects/{id}", id).with(user("alice")))
                .andExpect(jsonPath("$.furniture.length()").value(1));

        mvc.perform(post("/api/projects/{id}/layout/commands/confirm", id).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON).content(confirm))
                .andExpect(status().isOk()).andExpect(jsonPath("$.project.furniture.length()").value(0));
    }

    @Test
    void listsOnlyOwnedProjectsInDescendingUpdateOrder() throws Exception {
        String earlierCreated = createProject("list-owner");
        String laterCreated = createProject("list-owner");
        String otherOwner = createProject("other-list-owner");
        setUpdatedAt(laterCreated, "2020-01-01T00:00:00Z");
        setUpdatedAt(earlierCreated, "2020-01-02T00:00:00Z");
        setUpdatedAt(otherOwner, "2020-01-03T00:00:00Z");

        mvc.perform(get("/api/projects").with(user("list-owner")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].id").value(earlierCreated))
                .andExpect(jsonPath("$[1].id").value(laterCreated));
    }

    @Test
    void renamesProjectWithOrWithoutAnExpectedRevisionAndRejectsStaleWrites() throws Exception {
        String id = createProject("alice");
        String before = "2020-01-01T00:00:00Z";
        setUpdatedAt(id, before);

        JsonNode renamed = json(mvc.perform(patch("/api/projects/{id}", id).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"바꾼 이름\",\"expectedRevision\":0}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.name").value("바꾼 이름"))
                .andExpect(jsonPath("$.revision").value(1)));
        assertTrue(Instant.parse(renamed.path("updatedAt").asString()).isAfter(Instant.parse(before)));

        JsonNode saved = json(mvc.perform(get("/api/projects/{id}", id).with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("바꾼 이름"))
                .andExpect(jsonPath("$.revision").value(1)));
        mvc.perform(patch("/api/projects/{id}", id).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"오래된 변경\",\"expectedRevision\":0}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("프로젝트가 변경되었습니다. 최신 상태를 불러와 주세요."));
        assertEquals(saved, json(mvc.perform(get("/api/projects/{id}", id).with(user("alice")))
                .andExpect(status().isOk())));

        mvc.perform(patch("/api/projects/{id}", id).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"버전 생략\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("버전 생략"))
                .andExpect(jsonPath("$.revision").value(2));
    }

    @Test
    void rejectsInvalidProjectNamesAndRenameRevisionsWithoutChangingProjects() throws Exception {
        String id = createProject("validation-owner");
        JsonNode before = json(mvc.perform(get("/api/projects").with(user("validation-owner")))
                .andExpect(status().isOk()));
        for (String invalidName : List.of("", "\u00A0", "a".repeat(1025))) {
            String body = mapper.createObjectNode().put("name", invalidName).toString();
            for (MockHttpServletRequestBuilder request : List.of(
                    patch("/api/projects/{id}", id), post("/api/projects/{id}/duplicate", id))) {
                mvc.perform(request.with(user("validation-owner")).contentType(MediaType.APPLICATION_JSON).content(body))
                        .andExpect(status().isBadRequest());
            }
        }
        for (String body : List.of("{}", "{\"name\":\"새 이름\",\"expectedRevision\":-1}")) {
            mvc.perform(patch("/api/projects/{id}", id).with(user("validation-owner"))
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        assertEquals(before, json(mvc.perform(get("/api/projects").with(user("validation-owner")))
                .andExpect(status().isOk())));
    }

    @Test
    void duplicatesRoomAndFurnitureWithNewIdentityAndEmptyFloorPlan() throws Exception {
        String id = createProject("alice");
        JsonNode room;
        try (var fixture = getClass().getResourceAsStream("/contracts/room-v2.json")) {
            room = mapper.readTree(fixture).path("room");
        }
        mvc.perform(put("/api/projects/{id}/room", id).with(user("alice")).contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.createObjectNode().set("room", room).toString()))
                .andExpect(status().isOk());
        mvc.perform(put("/api/projects/{id}/layout", id).with(user("alice")).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"furniture":[{"id":"one","catalogId":"chair-shell","name":"의자","category":"의자",
                                "x":1,"z":1,"rotation":12.5,"color":"#4A665A"}]}
                                """))
                .andExpect(status().isOk());
        MockMultipartFile file = new MockMultipartFile("file", "plan.pdf", "application/pdf", "%PDF-1.7\n".getBytes(UTF_8));
        JsonNode source = json(mvc.perform(multipart("/api/projects/{id}/floor-plan", id).file(file).with(user("alice")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.floorPlan.jobId").isNotEmpty()));
        String jobId = source.path("floorPlan").path("jobId").asString();

        JsonNode copy = json(mvc.perform(post("/api/projects/{id}/duplicate", id).with(user("alice")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("권한 검사 사본"))
                .andExpect(jsonPath("$.revision").value(0))
                .andExpect(jsonPath("$.floorPlan.fileName").value(""))
                .andExpect(jsonPath("$.floorPlan.size").value(0))
                .andExpect(jsonPath("$.floorPlan.status").value("EMPTY"))
                .andExpect(jsonPath("$.floorPlan.progress").value(0))
                .andExpect(jsonPath("$.floorPlan.uploadedAt").doesNotExist())
                .andExpect(jsonPath("$.floorPlan.jobId").doesNotExist()));
        String copyId = copy.path("id").asString();
        assertNotEquals(id, copyId);
        JsonNode savedCopy = json(mvc.perform(get("/api/projects/{id}", copyId).with(user("alice")))
                .andExpect(status().isOk()));
        JsonNode savedSource = json(mvc.perform(get("/api/projects/{id}", id).with(user("alice")))
                .andExpect(status().isOk()));
        for (String field : List.of("roomType", "dimensions", "room", "furniture")) {
            assertEquals(savedSource.path(field), copy.path(field), field);
            assertEquals(savedSource.path(field), savedCopy.path(field), field);
        }
        assertEquals(jobId, savedSource.path("floorPlan").path("jobId").asString());
        assertEquals(copy.path("floorPlan"), savedCopy.path("floorPlan"));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM floor_plan_jobs WHERE project_id = ?", Integer.class, copyId));
        mvc.perform(get("/api/projects/{id}", copyId).with(user("bob"))).andExpect(status().isNotFound());
    }

    @Test
    void acceptsACustomCopyNameAndKeepsEmojiWholeWhenTruncatingTheDefault() throws Exception {
        // The emoji straddles the last UTF-16 code unit available before the suffix.
        String prefix = "가".repeat(1020);
        String id = createProject("alice", prefix + "🛋나");
        mvc.perform(post("/api/projects/{id}/duplicate", id).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value(prefix + " 사본"));
        mvc.perform(post("/api/projects/{id}/duplicate", id).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"다른 배치\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("다른 배치"));
    }

    @Test
    void hidesMissingAndOtherOwnersProjectsFromRenameAndDuplicate() throws Exception {
        String id = createProject("alice");
        for (String hidden : List.of(id, "missing-project")) {
            mvc.perform(patch("/api/projects/{id}", hidden).with(user("bob")).contentType(MediaType.APPLICATION_JSON)
                            .content("{\"name\":\"새 이름\"}"))
                    .andExpect(status().isNotFound());
            mvc.perform(post("/api/projects/{id}/duplicate", hidden).with(user("bob")))
                    .andExpect(status().isNotFound());
        }
        mvc.perform(get("/api/projects/{id}", id).with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("권한 검사"))
                .andExpect(jsonPath("$.revision").value(0));
    }

    private static RequestPostProcessor user(String subject) {
        return jwt().jwt(token -> token.subject(subject));
    }

    private String createProject(String owner) throws Exception {
        return createProject(owner, "권한 검사");
    }

    private String createProject(String owner, String name) throws Exception {
        var request = mapper.readTree("""
                {"roomType":"거실","dimensions":{"width":8,"depth":6,"height":2.4}}
                """).asObject().put("name", name);
        return json(mvc.perform(post("/api/projects").with(user(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(request.toString()))
                .andExpect(status().isCreated())).path("id").asString();
    }

    private JsonNode json(ResultActions result) throws Exception {
        return mapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private void setUpdatedAt(String id, String updatedAt) {
        jdbc.update("UPDATE projects SET updated_at = ?::timestamptz WHERE id = ?", updatedAt, id);
    }
}
