package com.kokoro.room;

import com.kokoro.room.project.FloorPlanJobDispatcher;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class LayoutIntentApiTest {
    @TempDir static Path storage;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, "layout_intents");
        registry.add("app.floor-plan-storage-root", () -> storage.toString());
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @MockitoBean FloorPlanJobDispatcher dispatcher;

    private static final String LAYOUT = """
            {"furniture":[
              {"id":"sofa-a","catalogId":"sofa-cloud","name":"클라우드 소파","category":"소파","x":6.5,"z":4.5,"rotation":0,"color":"#D8C8B8"},
              {"id":"chair-a","catalogId":"chair-shell","name":"셸 체어","category":"의자","x":1.0,"z":1.0,"rotation":0,"color":"#4A665A"},
              {"id":"chair-b","catalogId":"chair-shell","name":"셸 체어","category":"의자","x":2.5,"z":1.0,"rotation":0,"color":"#4A665A"}
            ]}""";

    @Test
    void proposalIsOnlyAppliedAfterConfirm() throws Exception {
        String id = projectWithFurniture();

        JsonNode proposal = intents(id, "{\"type\":\"REMOVE\",\"targetQuery\":\"소파\"}", null, 200);
        assertThat(proposal.path("requiresConfirmation").asBoolean()).isTrue();
        assertThat(proposal.path("appliedActions")).isEmpty();
        assertThat(furnitureIds(project(id))).containsExactlyInAnyOrder("sofa-a", "chair-a", "chair-b");

        JsonNode confirmed = send(id, "/layout/commands/confirm", "{\"proposalId\":\"" + proposal.path("proposalId").asString() + "\"}", 200);
        assertThat(furnitureIds(confirmed.path("project"))).containsExactlyInAnyOrder("chair-a", "chair-b");
        assertThat(furnitureIds(project(id))).containsExactlyInAnyOrder("chair-a", "chair-b");
    }

    @Test
    void duplicateTargetsReturnCandidatesAndTheSelectionIsProposed() throws Exception {
        String id = projectWithFurniture();
        String rotate = "{\"type\":\"ROTATE\",\"targetQuery\":\"의자\",\"rotation\":90}";

        JsonNode candidates = intents(id, rotate, null, 200);
        assertThat(candidates.path("candidates")).hasSize(2);
        assertThat(candidates.path("proposalId").isNull()).isTrue();

        JsonNode proposal = intents(id, rotate, "{\"0\":\"chair-b\"}", 200);
        JsonNode confirmed = send(id, "/layout/commands/confirm", "{\"proposalId\":\"" + proposal.path("proposalId").asString() + "\"}", 200);
        for (JsonNode item : confirmed.path("project").path("furniture")) {
            if (item.path("id").asString().equals("chair-b")) assertThat(item.path("rotation").asDouble()).isEqualTo(90.0);
            if (item.path("id").asString().equals("chair-a")) assertThat(item.path("rotation").asDouble()).isZero();
        }
    }

    @Test
    void movingAndRotatingCustomFurnitureKeepsItsSize() throws Exception {
        String id = projectWithFurniture();
        mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON).content("""
                        {"furniture":[{"id":"fridge","catalogId":"custom-box","name":"냉장고","category":"기타","x":1.0,"z":1.0,"rotation":0,"color":"#F2F2F2",
                          "size":{"width":0.5,"depth":0.56,"height":1.05}}]}
                        """))
                .andExpect(status().isOk());

        JsonNode proposal = intents(id, "{\"type\":\"ROTATE\",\"targetQuery\":\"냉장고\",\"rotation\":90}", null, 200);
        JsonNode confirmed = send(id, "/layout/commands/confirm", "{\"proposalId\":\"" + proposal.path("proposalId").asString() + "\"}", 200);
        JsonNode fridge = confirmed.path("project").path("furniture").get(0);
        assertThat(fridge.path("rotation").asDouble()).isEqualTo(90.0);
        assertThat(fridge.path("size").path("height").asDouble()).isEqualTo(1.05);
        assertThat(project(id).path("furniture").get(0).path("size").path("width").asDouble()).isEqualTo(0.5);
    }

    @Test
    void addUsesTheRegisteredFurnitureDefinition() throws Exception {
        String id = projectWithFurniture();

        JsonNode proposal = intents(id, "{\"type\":\"ADD\",\"catalogId\":\"sofa-moss\"}", null, 200);
        JsonNode confirmed = send(id, "/layout/commands/confirm", "{\"proposalId\":\"" + proposal.path("proposalId").asString() + "\"}", 200);
        JsonNode added = null;
        for (JsonNode item : confirmed.path("project").path("furniture")) {
            if (item.path("catalogId").asString().equals("sofa-moss")) added = item;
        }
        assertThat(added).isNotNull();
        assertThat(added.path("name").asString()).isEqualTo("모스 소파");
        assertThat(added.path("category").asString()).isEqualTo("소파");
    }

    @Test
    void invalidOrUnsupportedIntentsChangeNothing() throws Exception {
        String id = projectWithFurniture();
        long revision = project(id).path("revision").asLong();

        intents(id, "{\"type\":\"ADD\",\"catalogId\":\"no-such-item\"}", null, 400);
        intents(id, "{\"type\":\"MOVE\",\"targetQuery\":\"소파\"}", null, 400);
        intents(id, "{\"type\":\"ADD\",\"catalogId\":\"sofa-moss\",\"anchorQuery\":\"창문\"}", null, 400);
        intents(id, "{\"type\":\"ROTATE\",\"targetQuery\":\"소파\",\"rotation\":45.5}", null, 400);
        intents(id, "{\"type\":\"MOVE\",\"targetQuery\":\"소파\",\"x\":1,\"z\":2}", null, 400);
        intents(id, "{\"type\":\"REMOVE\",\"targetQuery\":\"침대\"}", null, 400);
        intents(id, "{\"type\":\"ROTATE\",\"targetQuery\":\"의자\",\"rotation\":90}", "{\"0\":\"sofa-a\"}", 400);

        assertThat(project(id).path("revision").asLong()).isEqualTo(revision);
        assertThat(furnitureIds(project(id))).containsExactlyInAnyOrder("sofa-a", "chair-a", "chair-b");
    }

    private static String room(String openings) {
        return """
                {"room":{"version":2,"unit":"m","wallHeight":2.4,"bounds":{"width":8,"depth":6},
                 "outline":[[0,0],[8,0],[8,6],[0,6]],
                 "walls":[{"id":"top","a":[0,0],"b":[8,0],"thickness":0.2},{"id":"right","a":[8,0],"b":[8,6],"thickness":0.2},
                          {"id":"bottom","a":[8,6],"b":[0,6],"thickness":0.2},{"id":"left","a":[0,6],"b":[0,0],"thickness":0.2}],
                 "openings":[%s]}}""".formatted(openings);
    }

    private static final String WINDOW_ON_TOP = "{\"id\":\"win\",\"wallId\":\"top\",\"type\":\"window\",\"from\":3.5,\"to\":4.5,\"bottom\":0.9,\"top\":2.1}";
    private static final String DOOR_ON_BOTTOM = "{\"id\":\"door\",\"wallId\":\"bottom\",\"type\":\"door\",\"from\":1.0,\"to\":1.9,\"bottom\":0,\"top\":2.1}";

    private void saveRoom(String id, String openings) throws Exception {
        mvc.perform(put("/api/projects/{id}/room", id).contentType(MediaType.APPLICATION_JSON).content(room(openings)))
                .andExpect(status().isOk());
    }

    @Test
    void addNearTheWindowProposesASpotBesideTheWindowAndConfirmApplies() throws Exception {
        String id = projectWithFurniture();
        saveRoom(id, WINDOW_ON_TOP);

        JsonNode proposal = intents(id, "{\"type\":\"ADD\",\"catalogId\":\"chair-sand\",\"anchorQuery\":\"창가\"}", null, 200);

        JsonNode command = proposal.path("proposedCommands").get(0);
        assertThat(command.path("type").asString()).isEqualTo("ADD");
        assertThat(command.path("x").asDouble()).isBetween(3.0, 5.0);
        assertThat(command.path("z").asDouble()).isLessThan(1.5);
        assertThat(furnitureIds(project(id))).hasSize(3);

        JsonNode confirmed = send(id, "/layout/commands/confirm", "{\"proposalId\":\"" + proposal.path("proposalId").asString() + "\"}", 200);
        JsonNode added = null;
        for (JsonNode item : confirmed.path("project").path("furniture")) {
            if (item.path("catalogId").asString().equals("chair-sand")) added = item;
        }
        assertThat(added).isNotNull();
        assertThat(added.path("x").asDouble()).isEqualTo(command.path("x").asDouble());
        assertThat(added.path("z").asDouble()).isEqualTo(command.path("z").asDouble());
    }

    @Test
    void roomWithoutTheRequestedAnchorIsRejectedWithACodeAndNothingChanges() throws Exception {
        String id = projectWithFurniture();
        saveRoom(id, DOOR_ON_BOTTOM);
        long revision = project(id).path("revision").asLong();

        JsonNode problem = intents(id, "{\"type\":\"ADD\",\"catalogId\":\"chair-sand\",\"anchorQuery\":\"창가\"}", null, 400);

        assertThat(problem.path("code").asString()).isEqualTo("NO_ANCHOR");
        intents(id, "{\"type\":\"MOVE\",\"targetQuery\":\"소파\",\"anchorQuery\":\"벽\"}", null, 400);
        assertThat(project(id).path("revision").asLong()).isEqualTo(revision);
    }

    @Test
    void moveNearTheWindowKeepsTheRotationAndConfirmMovesIt() throws Exception {
        String id = projectWithFurniture();
        saveRoom(id, WINDOW_ON_TOP + "," + DOOR_ON_BOTTOM);
        mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON)
                        .content(LAYOUT.replace("\"id\":\"sofa-a\",\"catalogId\":\"sofa-cloud\",\"name\":\"클라우드 소파\",\"category\":\"소파\",\"x\":6.5,\"z\":4.5,\"rotation\":0",
                                "\"id\":\"sofa-a\",\"catalogId\":\"sofa-cloud\",\"name\":\"클라우드 소파\",\"category\":\"소파\",\"x\":6.5,\"z\":4.5,\"rotation\":180")))
                .andExpect(status().isOk());

        JsonNode proposal = intents(id, "{\"type\":\"MOVE\",\"targetQuery\":\"소파\",\"anchorQuery\":\"창문\",\"relation\":\"NEAR\"}", null, 200);
        JsonNode confirmed = send(id, "/layout/commands/confirm", "{\"proposalId\":\"" + proposal.path("proposalId").asString() + "\"}", 200);

        JsonNode sofa = null;
        for (JsonNode item : confirmed.path("project").path("furniture")) {
            if (item.path("id").asString().equals("sofa-a")) sofa = item;
        }
        assertThat(sofa).isNotNull();
        assertThat(sofa.path("z").asDouble()).isLessThan(2.0);
        assertThat(sofa.path("rotation").asDouble()).isEqualTo(180.0);
    }

    @Test
    void chainedAddAndRotateKeepsTheGeneratedIdThroughConfirm() throws Exception {
        String created = mvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"연속 의도\",\"roomType\":\"거실\",\"dimensions\":{\"width\":8,\"depth\":6,\"height\":2.4}}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = mapper.readTree(created).path("id").asString();
        saveRoom(id, WINDOW_ON_TOP);

        JsonNode proposal = intents(id,
                "{\"type\":\"ADD\",\"catalogId\":\"chair-shell\",\"anchorQuery\":\"창가\"},{\"type\":\"ROTATE\",\"targetQuery\":\"의자\",\"rotation\":90}",
                null, 200);
        JsonNode commands = proposal.path("proposedCommands");
        assertThat(commands).hasSize(2);
        String addedId = commands.get(0).path("furnitureId").asString();
        assertThat(addedId).isNotBlank();
        assertThat(commands.get(1).path("furnitureId").asString()).isEqualTo(addedId);
        assertThat(commands.get(0).path("z").asDouble()).isLessThan(1.5);

        JsonNode confirmed = send(id, "/layout/commands/confirm",
                "{\"proposalId\":\"" + proposal.path("proposalId").asString() + "\"}", 200);
        assertThat(confirmed.path("project").path("furniture")).hasSize(1);
        JsonNode chair = confirmed.path("project").path("furniture").get(0);
        assertThat(chair.path("id").asString()).isEqualTo(addedId);
        assertThat(chair.path("rotation").asDouble()).isEqualTo(90.0);
        assertThat(chair.path("z").asDouble()).isLessThan(1.5);
    }

    @Test
    void movingAFurnitureRotatedByAnEarlierIntentUsesItsLatestRotation() throws Exception {
        String id = projectWithFurniture();
        saveRoom(id, WINDOW_ON_TOP);

        JsonNode proposal = intents(id,
                "{\"type\":\"ROTATE\",\"targetQuery\":\"소파\",\"rotation\":90},{\"type\":\"MOVE\",\"targetQuery\":\"소파\",\"anchorQuery\":\"창가\"}",
                null, 200);
        JsonNode move = proposal.path("proposedCommands").get(1);
        assertThat(move.path("type").asString()).isEqualTo("MOVE");
        // sofa-cloud is 2.2m wide; rotated 90 deg its depth half-extent is 1.1m plus wall half-thickness 0.1m.
        assertThat(move.path("z").asDouble()).isBetween(1.2, 2.0);

        JsonNode confirmed = send(id, "/layout/commands/confirm",
                "{\"proposalId\":\"" + proposal.path("proposalId").asString() + "\"}", 200);
        JsonNode sofa = null;
        for (JsonNode item : confirmed.path("project").path("furniture")) {
            if (item.path("id").asString().equals("sofa-a")) sofa = item;
        }
        assertThat(sofa).isNotNull();
        assertThat(sofa.path("rotation").asDouble()).isEqualTo(90.0);
        assertThat(sofa.path("z").asDouble()).isBetween(1.2, 2.0);
    }

    private JsonNode rawIntent(String id, String intentJson, int expected) throws Exception {
        return send(id, "/layout/intents", "{\"intent\":" + intentJson + "}", expected);
    }

    @Test
    void aRejectionIsAnsweredWithItsReasonAndStoresNoProposal() throws Exception {
        String id = projectWithFurniture();
        long revision = project(id).path("revision").asLong();

        JsonNode answer = rawIntent(id, "{\"version\":1,\"reject\":{\"reason\":\"카탈로그에 없는 가구라서 놓을 수 없어요.\"}}", 200);

        assertThat(answer.path("reply").asString()).isEqualTo("카탈로그에 없는 가구라서 놓을 수 없어요.");
        assertThat(answer.path("requiresConfirmation").asBoolean()).isFalse();
        assertThat(answer.path("proposalId").isNull() || answer.path("proposalId").isMissingNode()).isTrue();
        assertThat(answer.path("proposedCommands")).isEmpty();
        assertThat(answer.path("candidates")).isEmpty();
        assertThat(project(id).path("revision").asLong()).isEqualTo(revision);
        assertThat(furnitureIds(project(id))).containsExactlyInAnyOrder("sofa-a", "chair-a", "chair-b");
    }

    @Test
    void aRejectionStillChecksTheProjectRevision() throws Exception {
        String id = projectWithFurniture();
        long revision = project(id).path("revision").asLong();

        send(id, "/layout/intents", "{\"intent\":{\"version\":1,\"reject\":{\"reason\":\"안내\"}},\"expectedRevision\":" + (revision + 5) + "}", 409);
    }

    @Test
    void aRejectionMixedWithIntentsOrWithoutAReasonIsInvalid() throws Exception {
        String id = projectWithFurniture();

        rawIntent(id, "{\"version\":1,\"intents\":[{\"type\":\"CLEAR\"}],\"reject\":{\"reason\":\"안내\"}}", 400);
        rawIntent(id, "{\"version\":1,\"reject\":{}}", 400);
        assertThat(furnitureIds(project(id))).containsExactlyInAnyOrder("sofa-a", "chair-a", "chair-b");
    }

    private static final String TABLE_ON_THE_DEFAULT_SPOT = """
            {"furniture":[
              {"id":"table-a","catalogId":"table-oak","name":"오크 테이블","category":"테이블","x":4.0,"z":3.0,"rotation":0,"color":"#B08A5B"}
            ]}""";

    private String projectWith(String layout, String dimensions) throws Exception {
        String created = mvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"기본 위치\",\"roomType\":\"거실\",\"dimensions\":" + dimensions + "}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = mapper.readTree(created).path("id").asString();
        mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON).content(layout))
                .andExpect(status().isOk());
        return id;
    }

    @Test
    void addWithoutAnchorKeepsTheDefaultSpotWhenItIsFree() throws Exception {
        String id = projectWithFurniture();

        JsonNode proposal = intents(id, "{\"type\":\"ADD\",\"catalogId\":\"sofa-moss\"}", null, 200);

        JsonNode command = proposal.path("proposedCommands").get(0);
        assertThat(command.path("x").asDouble()).isEqualTo(4.0);
        assertThat(command.path("z").asDouble()).isEqualTo(3.0);
    }

    @Test
    void addWithoutAnchorMovesToTheNearestFreeSpotWhenTheDefaultIsTaken() throws Exception {
        String id = projectWith(TABLE_ON_THE_DEFAULT_SPOT, "{\"width\":8,\"depth\":6,\"height\":2.4}");

        JsonNode proposal = intents(id, "{\"type\":\"ADD\",\"catalogId\":\"sofa-moss\"}", null, 200);
        JsonNode command = proposal.path("proposedCommands").get(0);
        double distance = Math.hypot(command.path("x").asDouble() - 4.0, command.path("z").asDouble() - 3.0);
        assertThat(distance).isGreaterThan(0.0).isLessThan(3.0);
        assertThat(furnitureIds(project(id))).containsExactly("table-a");

        JsonNode confirmed = send(id, "/layout/commands/confirm", "{\"proposalId\":\"" + proposal.path("proposalId").asString() + "\"}", 200);
        assertThat(confirmed.path("project").path("furniture")).hasSize(2);
        assertThat(project(id).path("furniture")).hasSize(2);

        JsonNode again = intents(id, "{\"type\":\"ADD\",\"catalogId\":\"sofa-moss\"}", null, 200);
        JsonNode second = again.path("proposedCommands").get(0);
        assertThat(second.path("x").asDouble() + "," + second.path("z").asDouble())
                .isNotEqualTo(command.path("x").asDouble() + "," + command.path("z").asDouble());
    }

    @Test
    void severalCopiesWithoutAnchorDoNotOverlapEachOther() throws Exception {
        String id = projectWith(TABLE_ON_THE_DEFAULT_SPOT, "{\"width\":8,\"depth\":6,\"height\":2.4}");

        JsonNode proposal = intents(id, "{\"type\":\"ADD\",\"catalogId\":\"chair-sand\",\"count\":3}", null, 200);

        assertThat(proposal.path("proposedCommands")).hasSize(3);
        java.util.Set<String> spots = new java.util.HashSet<>();
        for (JsonNode command : proposal.path("proposedCommands")) {
            spots.add(command.path("x").asDouble() + "," + command.path("z").asDouble());
        }
        assertThat(spots).hasSize(3);
    }

    @Test
    void addWithoutAnchorIsRejectedWithACodeWhenNoFreeSpotExists() throws Exception {
        String id = projectWith("{\"furniture\":[]}", "{\"width\":1,\"depth\":1,\"height\":2.4}");
        long revision = project(id).path("revision").asLong();

        JsonNode problem = intents(id, "{\"type\":\"ADD\",\"catalogId\":\"sofa-moss\"}", null, 400);

        assertThat(problem.path("code").asString()).isEqualTo("NO_VALID_PLACEMENT");
        assertThat(project(id).path("revision").asLong()).isEqualTo(revision);
    }

    private String projectWithFurniture() throws Exception {
        String created = mvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"의도 검증\",\"roomType\":\"거실\",\"dimensions\":{\"width\":8,\"depth\":6,\"height\":2.4}}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = mapper.readTree(created).path("id").asString();
        mvc.perform(put("/api/projects/{id}/layout", id).contentType(MediaType.APPLICATION_JSON).content(LAYOUT))
                .andExpect(status().isOk());
        return id;
    }

    private JsonNode intents(String id, String intent, String selections, int expected) throws Exception {
        String body = "{\"intent\":{\"version\":1,\"intents\":[" + intent + "]}"
                + (selections == null ? "" : ",\"selections\":" + selections) + "}";
        return send(id, "/layout/intents", body, expected);
    }

    private JsonNode send(String id, String path, String body, int expected) throws Exception {
        String response = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/projects/{id}" + path, id).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().is(expected)).andReturn().getResponse().getContentAsString();
        return mapper.readTree(response);
    }

    private JsonNode project(String id) throws Exception {
        return mapper.readTree(mvc.perform(get("/api/projects/{id}", id)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private java.util.List<String> furnitureIds(JsonNode project) {
        java.util.List<String> ids = new java.util.ArrayList<>();
        for (JsonNode item : project.path("furniture")) ids.add(item.path("id").asString());
        return ids;
    }
}
