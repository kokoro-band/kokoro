package com.kokoro.room.project;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import tools.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

import java.time.Instant;
import java.util.List;
import java.util.Objects;

public final class ProjectModels {
    private ProjectModels() {}

    public enum ConversionStatus { EMPTY, PROCESSING, READY, FAILED }

    public record Dimensions(double width, double depth, double height) {}

    public record FloorPlan(
            String fileName,
            long size,
            ConversionStatus status,
            int progress,
            Instant uploadedAt,
            String jobId,
            @JsonIgnore
            String objectKey,
            String errorCode,
            String errorMessage,
            boolean retryable
    ) {}

    public record FloorPlanJob(
            String jobId,
            String projectId,
            @JsonIgnore
            String objectKey,
            ConversionStatus status,
            int progress,
            String errorCode,
            String errorMessage,
            boolean retryable,
            Instant createdAt,
            Instant startedAt,
            Instant completedAt
    ) {}

    /**
     * Room structure built by the user. Lengths are meters and floor coordinates start
     * at the top-left corner of {@link RoomBounds}. See docs/contracts/README.md.
     */
    public record RoomModel(
            @NotNull Integer version,
            @NotBlank String unit,
            @NotNull Double wallHeight,
            @NotNull RoomBounds bounds,
            @NotNull List<Point> outline,
            @NotNull List<@Valid Wall> walls,
            @NotNull List<@Valid Opening> openings,
            List<RoomLabel> rooms,
            Point spawn,
            RoomSource source
    ) {}

    public record RoomBounds(double width, double depth) {}

    public record Wall(
            @NotBlank String id,
            @NotNull Point a,
            @NotNull Point b,
            @NotNull Double thickness
    ) {}

    public record Opening(
            @NotBlank String id,
            @NotBlank String wallId,
            @NotBlank String type,
            @NotNull Double from,
            @NotNull Double to,
            @NotNull Double bottom,
            @NotNull Double top
    ) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record RoomLabel(String name, List<Point> polygon, String floorFinish, String wallFinish, String ceilingFinish, RoomFinish finish) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record RoomFinish(String floor, String wall) {}

    public record RoomSource(double areaPyeong, int roomCount, String preset) {}

    public record Point(double x, double z) {
        @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
        public static Point fromJson(JsonNode value) {
            if (!value.isArray() || value.size() != 2
                    || !value.get(0).isNumber() || !value.get(1).isNumber()) {
                throw new IllegalArgumentException("좌표는 숫자 두 개의 [x, z] 배열이어야 합니다.");
            }
            double x = value.get(0).doubleValue();
            double z = value.get(1).doubleValue();
            if (!Double.isFinite(x) || !Double.isFinite(z)) {
                throw new IllegalArgumentException("좌표는 유한한 숫자여야 합니다.");
            }
            return new Point(x, z);
        }

        @JsonValue
        public double[] coordinates() {
            return new double[] { x, z };
        }
    }

    public record FurnitureItem(
            @NotBlank String id,
            @NotBlank String catalogId,
            @NotBlank String name,
            @NotBlank String category,
            @NotNull Double x,
            @NotNull Double z,
            @NotNull Double rotation,
            @NotBlank String color,
            @JsonInclude(JsonInclude.Include.NON_NULL) Boolean locked,
            @JsonInclude(JsonInclude.Include.NON_NULL) String variantId,
            @JsonInclude(JsonInclude.Include.NON_NULL) FurnitureSize size,
            @JsonInclude(JsonInclude.Include.NON_NULL) Boolean flipX,
            @JsonInclude(JsonInclude.Include.NON_NULL) Boolean flipZ,
            @JsonInclude(JsonInclude.Include.NON_NULL) String modelCatalogId
    ) {
        public FurnitureItem(String id, String catalogId, String name, String category, Double x, Double z,
                             Double rotation, String color, Boolean locked, String variantId, FurnitureSize size) {
            this(id, catalogId, name, category, x, z, rotation, color, locked, variantId, size, null, null);
        }

        public FurnitureItem(String id, String catalogId, String name, String category, Double x, Double z,
                             Double rotation, String color) {
            this(id, catalogId, name, category, x, z, rotation, color, null, null, null, null);
        }

        public FurnitureItem(String id, String catalogId, String name, String category, Double x, Double z,
                             Double rotation, String color, FurnitureSize size) {
            this(id, catalogId, name, category, x, z, rotation, color, null, null, size, null);
        }

        public FurnitureItem(String id, String catalogId, String name, String category, Double x, Double z,
                             Double rotation, String color, Boolean locked, String variantId, FurnitureSize size,
                             String modelCatalogId) {
            this(id, catalogId, name, category, x, z, rotation, color, locked, variantId, size, null, null, modelCatalogId);
        }

        public FurnitureItem(String id, String catalogId, String name, String category, Double x, Double z,
                             Double rotation, String color, Boolean locked, String variantId, FurnitureSize size,
                             Boolean flipX, Boolean flipZ) {
            this(id, catalogId, name, category, x, z, rotation, color, locked, variantId, size, flipX, flipZ, null);
        }

        FurnitureItem withStoredReflections(FurnitureItem previous) {
            boolean same = previous != null && catalogId.equals(previous.catalogId) && Objects.equals(size, previous.size);
            Boolean xAxis = reflectionAxis(flipX, same ? previous.flipX : null);
            Boolean zAxis = reflectionAxis(flipZ, same ? previous.flipZ : null);
            return new FurnitureItem(id, catalogId, name, category, x, z, rotation, color, locked, variantId, size, xAxis, zAxis, modelCatalogId);
        }

        private static Boolean reflectionAxis(Boolean requested, Boolean stored) {
            if (requested == null) return stored;
            // An untouched legacy row stays unchanged when a modern client sends its default.
            if (!requested && stored == null) return null;
            return requested;
        }

        public boolean lockEnabled() {
            return Boolean.TRUE.equals(locked);
        }

        public FurnitureItem moved(double x, double z) {
            return new FurnitureItem(id, catalogId, name, category, x, z, rotation, color, locked, variantId, size, flipX, flipZ, modelCatalogId);
        }

        public FurnitureItem rotated(double rotation) {
            return new FurnitureItem(id, catalogId, name, category, x, z, rotation, color, locked, variantId, size, flipX, flipZ, modelCatalogId);
        }
    }

    /** Meters. Only furniture with {@link FurnitureSize#CATALOG_ID} has one. */
    public record FurnitureSize(Double width, Double depth, Double height) {
        public static final String CATALOG_ID = "custom-box";
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record ProjectFloor(
            String id,
            String name,
            Double elevation,
            Double height,
            @Valid RoomModel room,
            List<@NotNull @Valid FurnitureItem> furniture
    ) {}

    public record RenovationProject(
            String id,
            @JsonIgnore String ownerId,
            String name,
            String roomType,
            Dimensions dimensions,
            RoomModel room,
            FloorPlan floorPlan,
            List<FurnitureItem> furniture,
            Instant updatedAt,
            long revision,
            @JsonInclude(JsonInclude.Include.NON_NULL) JsonNode floors
    ) {
        public RenovationProject(String id, String ownerId, String name, String roomType, Dimensions dimensions,
                                 RoomModel room, FloorPlan floorPlan, List<FurnitureItem> furniture, Instant updatedAt, long revision) {
            this(id, ownerId, name, roomType, dimensions, room, floorPlan, furniture, updatedAt, revision, null);
        }
    }

    public record SaveFloorsRequest(
            @Valid RoomModel room,
            @NotNull List<@NotNull @Valid FurnitureItem> furniture,
            @NotNull List<@NotNull @Valid ProjectFloor> floors,
            @PositiveOrZero Long expectedRevision
    ) {}

    public record SaveRoomRequest(@NotNull @Valid RoomModel room, @PositiveOrZero Long expectedRevision, String floorId) {}

    public record CreateProjectRequest(
            @NotBlank String name,
            @NotBlank String roomType,
            @NotNull @Valid Dimensions dimensions,
            @Valid RoomModel room
    ) {}

    public record RenameProjectRequest(@NotBlank String name, @PositiveOrZero Long expectedRevision) {}

    public record DuplicateProjectRequest(String name) {}

    public record SaveLayoutRequest(@NotNull List<@Valid FurnitureItem> furniture, @PositiveOrZero Long expectedRevision, String floorId) {}

    public record ChatCommandRequest(@NotBlank String message, String furnitureId, @PositiveOrZero Long expectedRevision, String floorId) {}

    public record ConfirmCommandRequest(@NotBlank String proposalId) {}

    /** {@code selections} maps a 0-based intent index to the furnitureId the user picked among candidates. */
    public record LayoutIntentRequest(@NotNull tools.jackson.databind.JsonNode intent,
                                      java.util.Map<String, String> selections,
                                      @PositiveOrZero Long expectedRevision, String floorId) {}

    public enum LayoutActionType { ADD, MOVE, ROTATE, REMOVE, CLEAR }

    public record LayoutCommand(
            LayoutActionType type,
            String catalogId,
            String furnitureId,
            Double x,
            Double z,
            Integer rotation
    ) {}

    public record LayoutCandidate(String furnitureId, String name) {}

    /** A destructive command (CLEAR) staged for a one-time confirm within {@code expiresAt}. */
    public record LayoutProposal(
            String proposalId,
            String projectId,
            String ownerId,
            Instant baseUpdatedAt,
            Long baseRevision,
            List<LayoutCommand> commands,
            Instant createdAt,
            Instant expiresAt,
            Instant consumedAt,
            String floorId
    ) {}

    public record ChatCommandResponse(
            String reply,
            List<String> appliedActions,
            List<LayoutCommand> commands,
            boolean requiresConfirmation,
            RenovationProject project,
            String proposalId,
            Instant expiresAt,
            List<LayoutCommand> proposedCommands,
            List<LayoutCandidate> candidates
    ) {}
}
