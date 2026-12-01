package com.kokoro.room.project;

import com.kokoro.room.project.ProjectModels.ConversionStatus;
import com.kokoro.room.project.ProjectModels.Dimensions;
import com.kokoro.room.project.ProjectModels.FloorPlan;
import com.kokoro.room.project.ProjectModels.FurnitureItem;
import com.kokoro.room.project.ProjectModels.FurnitureSize;
import com.kokoro.room.project.ProjectModels.RenovationProject;
import com.kokoro.room.project.ProjectModels.RoomModel;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.context.annotation.DependsOn;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import static org.springframework.http.HttpStatus.CONFLICT;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
@DependsOn("flyway")
public class JdbcProjectRepository implements ProjectRepository {
    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final FurnitureRegistry furnitureRegistry;

    public JdbcProjectRepository(JdbcTemplate jdbc, ObjectMapper objectMapper, FurnitureRegistry furnitureRegistry) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.furnitureRegistry = furnitureRegistry;
    }

    @Override
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public List<RenovationProject> findAllByOwner(String ownerId) {
        Map<String, RenovationProject> projects = new LinkedHashMap<>();
        jdbc.query("""
                SELECT id, owner_id, name, room_type, width, depth, height, room,
                       floor_plan_file_name, floor_plan_size, floor_plan_status,
                       floor_plan_progress, floor_plan_uploaded_at, floor_plan_job_id,
                       floor_plan_object_key, floor_plan_error_code, floor_plan_error_message,
                       floor_plan_retryable, updated_at, revision, floors
                  FROM projects WHERE owner_id = ? ORDER BY updated_at DESC, id
                """, (rs, rowNum) -> mapProject(rs), ownerId)
                .forEach(project -> projects.put(project.id(), project));
        projects.values().forEach(project -> replaceFurniture(project));
        return new ArrayList<>(projects.values());
    }

    @Override
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Optional<RenovationProject> findById(String id) {
        return readById(id, false);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<RenovationProject> lockById(String id) {
        return readById(id, true);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public List<RenovationProject> lockProcessing() {
        // Lock the exact recovery set before any job row. New uploads outside this set are untouched.
        return jdbc.query("SELECT * FROM projects WHERE floor_plan_status = 'PROCESSING' ORDER BY id FOR UPDATE",
                (rs, rowNum) -> mapProject(rs));
    }

    private Optional<RenovationProject> readById(String id, boolean lock) {
        List<RenovationProject> projects = jdbc.query("""
                SELECT id, owner_id, name, room_type, width, depth, height, room,
                       floor_plan_file_name, floor_plan_size, floor_plan_status,
                       floor_plan_progress, floor_plan_uploaded_at, floor_plan_job_id,
                       floor_plan_object_key, floor_plan_error_code, floor_plan_error_message,
                       floor_plan_retryable, updated_at, revision, floors
                  FROM projects WHERE id = ?
                """ + (lock ? " FOR UPDATE" : ""), (rs, rowNum) -> mapProject(rs), id);
        if (projects.isEmpty()) return Optional.empty();
        RenovationProject project = projects.get(0);
        return Optional.of(replaceFurniture(project));
    }

    @Override
    public boolean tryStartFloorPlan(String projectId, String ownerId, FloorPlan floorPlan, Instant updatedAt) {
        return jdbc.update("""
                UPDATE projects
                   SET floor_plan_file_name = ?, floor_plan_size = ?, floor_plan_status = ?,
                       floor_plan_progress = ?, floor_plan_uploaded_at = ?, floor_plan_job_id = ?,
                       floor_plan_object_key = ?, floor_plan_error_code = ?, floor_plan_error_message = ?,
                       floor_plan_retryable = ?, updated_at = ?, revision = revision + 1
                 WHERE id = ? AND owner_id = ? AND floor_plan_status <> 'PROCESSING'
                """, floorPlan.fileName(), floorPlan.size(), floorPlan.status().name(), floorPlan.progress(),
                timestamp(floorPlan.uploadedAt()), floorPlan.jobId(), floorPlan.objectKey(), floorPlan.errorCode(),
                floorPlan.errorMessage(), floorPlan.retryable(), timestamp(updatedAt), projectId, ownerId) == 1;
    }

    @Override
    public boolean updateFloorPlanStatus(String projectId, String jobId, ConversionStatus status, int progress,
                                         String errorCode, String errorMessage, boolean retryable) {
        return jdbc.update("""
                UPDATE projects
                   SET floor_plan_status = ?, floor_plan_progress = ?, floor_plan_error_code = ?,
                       floor_plan_error_message = ?, floor_plan_retryable = ?, updated_at = ?, revision = revision + 1
                 WHERE id = ? AND floor_plan_job_id IS NOT DISTINCT FROM ? AND floor_plan_status = 'PROCESSING'
                """, status.name(), progress, errorCode, errorMessage, retryable,
                Timestamp.from(Instant.now()), projectId, jobId) == 1;
    }

    @Override
    @Transactional
    public void insert(RenovationProject project) {
        jdbc.update("""
                INSERT INTO projects (
                    id, owner_id, name, room_type, width, depth, height, room,
                    floor_plan_file_name, floor_plan_size, floor_plan_status,
                    floor_plan_progress, floor_plan_uploaded_at, floor_plan_job_id,
                    floor_plan_object_key, floor_plan_error_code, floor_plan_error_message,
                    floor_plan_retryable, updated_at, revision
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, project.id(), project.ownerId(), project.name(), project.roomType(),
                project.dimensions().width(), project.dimensions().depth(), project.dimensions().height(),
                writeRoom(project.room()),
                project.floorPlan().fileName(), project.floorPlan().size(), project.floorPlan().status().name(),
                project.floorPlan().progress(), timestamp(project.floorPlan().uploadedAt()), project.floorPlan().jobId(),
                project.floorPlan().objectKey(), project.floorPlan().errorCode(), project.floorPlan().errorMessage(),
                project.floorPlan().retryable(), timestamp(project.updatedAt()), project.revision());
        insertFurniture(project);
    }

    @Override
    @Transactional
    public void replaceLayout(RenovationProject project) {
        int changed = jdbc.update("""
                UPDATE projects SET updated_at = ?, revision = ? WHERE id = ? AND revision = ?
                """, timestamp(project.updatedAt()), project.revision(), project.id(), project.revision() - 1);
        if (changed != 1) throw new ResponseStatusException(CONFLICT, "프로젝트가 변경되었습니다. 최신 상태를 불러와 주세요.");
        jdbc.update("DELETE FROM furniture_items WHERE project_id = ?", project.id());
        insertFurniture(project);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void replaceRoom(RenovationProject project) {
        int changed = jdbc.update("""
                UPDATE projects SET room = ?::jsonb, updated_at = ?, revision = ?
                WHERE id = ? AND revision = ?
                """, writeRoom(project.room()), timestamp(project.updatedAt()), project.revision(),
                project.id(), project.revision() - 1);
        if (changed != 1) throw new ResponseStatusException(CONFLICT, "프로젝트가 변경되었습니다. 최신 상태를 불러와 주세요.");
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void replaceUpperFloors(RenovationProject project) {
        int changed = jdbc.update("""
                UPDATE projects SET floors = ?::jsonb, updated_at = ?, revision = ?
                 WHERE id = ? AND revision = ?
                """, objectMapper.writeValueAsString(project.floors()), timestamp(project.updatedAt()),
                project.revision(), project.id(), project.revision() - 1);
        if (changed != 1) throw new ResponseStatusException(CONFLICT, "프로젝트가 변경되었습니다. 최신 상태를 불러와 주세요.");
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void replaceFloors(RenovationProject project) {
        int changed = jdbc.update("""
                UPDATE projects SET room = ?::jsonb, floors = ?::jsonb, updated_at = ?, revision = ?
                 WHERE id = ? AND revision = ?
                """, writeRoom(project.room()), objectMapper.writeValueAsString(project.floors()),
                timestamp(project.updatedAt()), project.revision(), project.id(), project.revision() - 1);
        if (changed != 1) throw new ResponseStatusException(CONFLICT, "프로젝트가 변경되었습니다. 최신 상태를 불러와 주세요.");
        jdbc.update("DELETE FROM furniture_items WHERE project_id = ?", project.id());
        insertFurniture(project);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void rename(String id, String name, Instant updatedAt) {
        jdbc.update("UPDATE projects SET name = ?, updated_at = ?, revision = revision + 1 WHERE id = ?",
                name, timestamp(updatedAt), id);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void insertCopy(String sourceId, RenovationProject copy) {
        // Copy the raw floor plans so fields owned by newer editors survive unchanged.
        jdbc.update("""
                INSERT INTO projects (id, owner_id, name, room_type, width, depth, height, room, floors, updated_at)
                SELECT ?, owner_id, ?, room_type, width, depth, height, room, floors, ?
                  FROM projects WHERE id = ?
                """, copy.id(), copy.name(), timestamp(copy.updatedAt()), sourceId);
        insertFurniture(copy);
    }

    @Override
    public void delete(String id) {
        jdbc.update("DELETE FROM projects WHERE id = ?", id);
    }

    private RenovationProject replaceFurniture(RenovationProject project) {
        List<FurnitureItem> furniture = jdbc.query("""
                SELECT id, catalog_id, name, category, x, z, rotation, color, locked, variant_id, size_width, size_depth, size_height, flip_x, flip_z, model_catalog_id
                  FROM furniture_items WHERE project_id = ? ORDER BY item_order, id
                """, (rs, rowNum) -> {
            String catalogId = rs.getString("catalog_id");
            String category = rs.getString("category");
            String model = rs.getString("model_catalog_id");
            FurnitureSize size = rs.getObject("size_width") == null ? null : new FurnitureSize(rs.getDouble("size_width"),
                    rs.getDouble("size_depth"), rs.getDouble("size_height"));
            return new FurnitureItem(rs.getString("id"), catalogId, rs.getString("name"), category,
                    rs.getDouble("x"), rs.getDouble("z"), rs.getDouble("rotation"), rs.getString("color"),
                    rs.getObject("locked", Boolean.class), rs.getString("variant_id"), size,
                    rs.getObject("flip_x", Boolean.class), rs.getObject("flip_z", Boolean.class),
                    furnitureRegistry.supportsPhotoModel(catalogId, category, model) ? model : null);
        }, project.id());
        project.furniture().clear();
        project.furniture().addAll(furniture);
        return project;
    }

    private void insertFurniture(RenovationProject project) {
        for (int index = 0; index < project.furniture().size(); index++) {
            FurnitureItem item = project.furniture().get(index);
            jdbc.update("""
                    INSERT INTO furniture_items (
                        project_id, id, catalog_id, name, category, x, z, rotation, color, item_order,
                        locked, variant_id, size_width, size_depth, size_height, flip_x, flip_z, model_catalog_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, project.id(), item.id(), item.catalogId(), item.name(), item.category(),
                    item.x(), item.z(), item.rotation(), item.color(), index, item.locked(), item.variantId(),
                    item.size() == null ? null : item.size().width(),
                    item.size() == null ? null : item.size().depth(),
                    item.size() == null ? null : item.size().height(), item.flipX(), item.flipZ(), item.modelCatalogId());
        }
    }

    private RenovationProject mapProject(java.sql.ResultSet rs) throws java.sql.SQLException {
        String floors = rs.getString("floors");
        return new RenovationProject(
                rs.getString("id"), rs.getString("owner_id"), rs.getString("name"), rs.getString("room_type"),
                new Dimensions(rs.getDouble("width"), rs.getDouble("depth"), rs.getDouble("height")),
                readRoom(rs.getString("room")),
                new FloorPlan(rs.getString("floor_plan_file_name"), rs.getLong("floor_plan_size"),
                        ConversionStatus.valueOf(rs.getString("floor_plan_status")), rs.getInt("floor_plan_progress"),
                        instant(rs.getTimestamp("floor_plan_uploaded_at")), rs.getString("floor_plan_job_id"),
                        rs.getString("floor_plan_object_key"), rs.getString("floor_plan_error_code"),
                        rs.getString("floor_plan_error_message"), rs.getBoolean("floor_plan_retryable")),
                new ArrayList<>(), instant(rs.getTimestamp("updated_at")), rs.getLong("revision"),
                readFloors(floors));
    }

    private JsonNode readFloors(String json) {
        if (json == null) return null;
        JsonNode floors = objectMapper.readTree(json);
        // Keep older floor data intact. Only remove model references the current catalog cannot render.
        for (JsonNode floor : floors) {
            for (JsonNode node : floor.path("furniture")) {
                if (node instanceof ObjectNode item && item.has("modelCatalogId")
                        && !furnitureRegistry.supportsPhotoModel(item.path("catalogId").asString(""),
                        item.path("category").asString(""), item.path("modelCatalogId").asString(""))) {
                    item.remove("modelCatalogId");
                }
            }
        }
        return floors;
    }

    private String writeRoom(RoomModel room) {
        if (room == null) return null;
        return objectMapper.writeValueAsString(room);
    }

    private RoomModel readRoom(String json) {
        if (json == null || json.isBlank()) return null;
        return StoredRoomJson.read(objectMapper, json);
    }

    private static Timestamp timestamp(Instant value) {
        return value == null ? null : Timestamp.from(value);
    }

    private static Instant instant(Timestamp value) {
        return value == null ? null : value.toInstant();
    }
}
