package com.kokoro.room.project;

import com.kokoro.room.project.ProjectModels.ChatCommandResponse;
import com.kokoro.room.project.ProjectModels.ConversionStatus;
import com.kokoro.room.project.ProjectModels.CreateProjectRequest;
import com.kokoro.room.project.ProjectModels.Dimensions;
import com.kokoro.room.project.ProjectModels.FloorPlan;
import com.kokoro.room.project.ProjectModels.ProjectFloor;
import com.kokoro.room.project.ProjectModels.FurnitureItem;
import com.kokoro.room.project.ProjectModels.FloorPlanJob;
import com.kokoro.room.project.ProjectModels.LayoutActionType;
import com.kokoro.room.project.ProjectModels.LayoutCandidate;
import com.kokoro.room.project.ProjectModels.LayoutCommand;
import com.kokoro.room.project.ProjectModels.LayoutProposal;
import com.kokoro.room.floorplan.FloorPlanStorage;
import com.kokoro.room.floorplan.FloorPlanUploadValidator;
import com.kokoro.room.security.CurrentUser;
import com.kokoro.room.project.ProjectModels.RenovationProject;
import com.kokoro.room.project.ProjectModels.RoomBounds;
import com.kokoro.room.project.ProjectModels.RoomModel;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Set;
import java.util.Objects;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.CONFLICT;
import static org.springframework.http.HttpStatus.NOT_FOUND;
import static org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR;

@Service
public class ProjectService {
    private static final Duration PROPOSAL_TTL = Duration.ofMinutes(5);
    private final ObjectMapper objectMapper;
    private final ProjectRepository projectRepository;
    private final FloorPlanStorage floorPlanStorage;
    private final FloorPlanJobRepository floorPlanJobRepository;
    private final FloorPlanFileCleanup floorPlanFileCleanup;
    private final FurnitureRegistry furnitureRegistry;
    private final RelativePlacementPlanner relativePlacementPlanner;
    private final FloorPlanJobDispatcher floorPlanJobDispatcher;
    private final FloorPlanJobCoordinator floorPlanJobCoordinator;
    private final FurniturePlacementValidator furniturePlacementValidator;
    private final CurrentUser currentUser;
    private final LayoutCommandInterpreter layoutCommandInterpreter;
    private final RoomModelValidator roomModelValidator;
    private final LayoutProposalRepository layoutProposalRepository;

    public ProjectService(ProjectRepository projectRepository, FloorPlanStorage floorPlanStorage,
                          FloorPlanJobRepository floorPlanJobRepository, FloorPlanJobDispatcher floorPlanJobDispatcher,
                          FloorPlanJobCoordinator floorPlanJobCoordinator,
                          FurniturePlacementValidator furniturePlacementValidator,
                          CurrentUser currentUser, LayoutCommandInterpreter layoutCommandInterpreter,
                          RoomModelValidator roomModelValidator, LayoutProposalRepository layoutProposalRepository,
                          FloorPlanFileCleanup floorPlanFileCleanup, FurnitureRegistry furnitureRegistry,
                          RelativePlacementPlanner relativePlacementPlanner, ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        this.projectRepository = projectRepository;
        this.floorPlanStorage = floorPlanStorage;
        this.floorPlanJobRepository = floorPlanJobRepository;
        this.floorPlanJobDispatcher = floorPlanJobDispatcher;
        this.floorPlanJobCoordinator = floorPlanJobCoordinator;
        this.furniturePlacementValidator = furniturePlacementValidator;
        this.currentUser = currentUser;
        this.layoutCommandInterpreter = layoutCommandInterpreter;
        this.roomModelValidator = roomModelValidator;
        this.layoutProposalRepository = layoutProposalRepository;
        this.floorPlanFileCleanup = floorPlanFileCleanup;
        this.furnitureRegistry = furnitureRegistry;
        this.relativePlacementPlanner = relativePlacementPlanner;
    }

    public List<RenovationProject> findAll() {
        return projectRepository.findAllByOwner(currentUser.id());
    }

    public RenovationProject find(String id) {
        return projectRepository.findById(id).filter(this::owned)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "프로젝트를 찾을 수 없습니다."));
    }

    @Transactional
    public RenovationProject create(CreateProjectRequest request) {
        ProjectInputLimits.name(request.name());
        ProjectInputLimits.roomType(request.roomType());
        ProjectInputLimits.dimensions(request.dimensions());
        if (request.room() != null) roomModelValidator.validate(request.room());
        RenovationProject project = newProject(request.name(), request.roomType(), request.dimensions(), request.room(), new ArrayList<>());
        projectRepository.insert(project);
        return project;
    }

    @Transactional
    public RenovationProject rename(String id, String name, Long expectedRevision) {
        lock(id, expectedRevision);
        ProjectInputLimits.name(name);
        projectRepository.rename(id, name, Instant.now());
        return find(id);
    }

    @Transactional
    public RenovationProject duplicate(String id, String requestedName) {
        RenovationProject source = lock(id, null);
        String name = requestedName == null ? defaultCopyName(source.name()) : requestedName;
        ProjectInputLimits.name(name);
        RenovationProject copy = newProject(name, source.roomType(), source.dimensions(), source.room(), source.furniture());
        projectRepository.insertCopy(id, copy);
        return find(copy.id());
    }

    private RenovationProject newProject(String name, String roomType, Dimensions dimensions,
                                         RoomModel room, List<FurnitureItem> furniture) {
        return new RenovationProject(UUID.randomUUID().toString(), currentUser.id(), name, roomType, dimensions, room,
                new FloorPlan("", 0, ConversionStatus.EMPTY, 0, null, null, null, null, null, false),
                furniture, Instant.now(), 0);
    }

    private static String defaultCopyName(String name) {
        String suffix = " 사본";
        int end = Math.min(name.length(), ProjectInputLimits.MAX_NAME_LENGTH - suffix.length());
        if (end < name.length() && Character.isHighSurrogate(name.charAt(end - 1))) end--;
        return name.substring(0, end) + suffix;
    }

    @Transactional
    public void delete(String id) {
        RenovationProject project = lock(id, null);
        LinkedHashSet<String> objectKeys = new LinkedHashSet<>(floorPlanJobRepository.findObjectKeysByProject(id));
        if (project.floorPlan().objectKey() != null) {
            objectKeys.add(project.floorPlan().objectKey());
        }
        // Files are recorded here and removed after commit; a storage failure must not undo the delete.
        floorPlanFileCleanup.enqueue(id, objectKeys);
        floorPlanJobRepository.deleteByProject(id);
        projectRepository.delete(id);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                floorPlanFileCleanup.drain();
            }
        });
    }

    public RenovationProject uploadFloorPlan(String id, MultipartFile file) throws IOException {
        RenovationProject project = find(id);
        if (project.floorPlan().status() == ConversionStatus.PROCESSING && project.floorPlan().jobId() != null) {
            throw new ResponseStatusException(CONFLICT, "현재 도면 변환 작업이 진행 중입니다.");
        }

        FloorPlanStorage.StoredFloorPlan stored;
        try {
            MultipartFile validated = FloorPlanUploadValidator.validate(file);
            stored = floorPlanStorage.store(id, validated);
        } catch (IOException exception) {
            throw new ResponseStatusException(INTERNAL_SERVER_ERROR,
                    "도면 파일을 읽거나 저장하지 못했습니다. 다시 시도해 주세요.", exception);
        }
        String jobId = UUID.randomUUID().toString();
        RenovationProject updated;
        try {
            updated = floorPlanJobCoordinator.start(id, project.ownerId(), jobId, stored, Instant.now());
        } catch (RuntimeException | Error exception) {
            cleanupStoredFile(stored.objectKey(), exception);
            throw exception;
        }
        try {
            floorPlanJobDispatcher.dispatch(id, jobId);
        } catch (RuntimeException exception) {
            floorPlanJobCoordinator.fail(id, jobId, "DISPATCH_FAILED", "도면 변환 작업을 시작하지 못했습니다.");
            throw exception;
        }
        return updated;
    }

    public FloorPlanJob findFloorPlanJob(String projectId, String jobId) {
        find(projectId);
        return floorPlanJobRepository.findById(projectId, jobId)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "도면 변환 작업을 찾을 수 없습니다."));
    }

    @Transactional
    public RenovationProject saveLayout(String id, List<FurnitureItem> furniture, Long expectedRevision) {
        RenovationProject project = lock(id, expectedRevision);
        furniturePlacementValidator.validateData(furniture);
        RenovationProject updated = copy(project, project.floorPlan(), preserveStoredOptions(project.furniture(), furniture));
        projectRepository.replaceLayout(updated);
        return updated;
    }

    @Transactional
    public RenovationProject saveLayout(String id, List<FurnitureItem> furniture, Long revision, String floorId) {
        if (floorId == null) return saveLayout(id, furniture, revision);
        return saveFloorLayout(lock(id, revision), floorId, furniture);
    }

    @Transactional
    public RenovationProject saveFloors(String id, RoomModel room, List<FurnitureItem> furniture,
                                        List<ProjectFloor> floors, Long expectedRevision) {
        RenovationProject project = lock(id, expectedRevision);
        List<ProjectFloor> checked = checkFloors(floors);
        if (room != null) roomModelValidator.validate(room);
        furniturePlacementValidator.validateData(furniture);
        // Keep locked items attached to their floor even if the first floor changes.
        var previous = new HashMap<String, List<FurnitureItem>>();
        var originalData = new HashMap<String, JsonNode>();
        String first = project.floors() == null ? checked.get(0).id() : project.floors().get(0).path("id").asText();
        previous.put(first, project.furniture());
        if (project.floors() != null) {
            for (int i = 1; i < project.floors().size(); i++) {
                var stored = project.floors().get(i);
                originalData.put(stored.path("id").asText(), stored);
                var items = stored.path("furniture");
                var parsed = new ArrayList<FurnitureItem>();
                if (items.isArray()) for (var item : items) parsed.add(objectMapper.treeToValue(item, FurnitureItem.class));
                previous.put(stored.path("id").asText(), parsed);
            }
        }
        var requestedFloors = new ArrayList<List<FurnitureItem>>();
        requestedFloors.add(furniture);
        for (int i = 1; i < checked.size(); i++) requestedFloors.add(checked.get(i).furniture());
        var transferSources = uniqueTransferSources(previous, requestedFloors);
        ArrayNode savedFloors = objectMapper.createArrayNode();
        var baseFurniture = preserveStoredOptions(previous.getOrDefault(checked.get(0).id(), List.of()), furniture, transferSources);
        previous.remove(checked.get(0).id());
        savedFloors.add(objectMapper.valueToTree(checked.get(0)));
        for (var floor : checked.subList(1, checked.size())) {
            if (floor.room() != null) roomModelValidator.validate(floor.room());
            furniturePlacementValidator.validateData(floor.furniture());
            var oldFurniture = previous.getOrDefault(floor.id(), List.of());
            var kept = preserveStoredOptions(oldFurniture, floor.furniture(), transferSources);
            previous.remove(floor.id());
            ObjectNode encoded = objectMapper.valueToTree(new ProjectFloor(floor.id(), floor.name(),
                    floor.elevation(), floor.height(), floor.room(), kept));
            var raw = originalData.get(floor.id());
            if (raw != null) {
                // A rename or new storey must not rewrite an untouched v16 plan or its furniture.
                if (raw.path("room").isObject() && floor.room() != null
                        && floor.room().equals(StoredRoomJson.read(objectMapper, raw.get("room").toString())))
                    encoded.set("room", raw.get("room"));
                if (kept.equals(oldFurniture) && raw.has("furniture"))
                    encoded.set("furniture", raw.get("furniture"));
            }
            savedFloors.add(encoded);
        }
        for (var removed : previous.values()) preserveStoredOptions(removed, List.of());
        var updated = new RenovationProject(project.id(), project.ownerId(), project.name(), project.roomType(),
                project.dimensions(), room, project.floorPlan(), baseFurniture, Instant.now(), project.revision() + 1,
                savedFloors);
        projectRepository.replaceFloors(updated);
        return updated;
    }

    static final int MAX_FLOORS = 20;
    static final int MAX_FLOOR_NAME = 40;

    private static List<ProjectFloor> checkFloors(List<ProjectFloor> floors) {
        if (floors.isEmpty() || floors.size() > MAX_FLOORS) {
            throw new ResponseStatusException(BAD_REQUEST, "층은 1~" + MAX_FLOORS + "개여야 합니다.");
        }
        Set<String> ids = new HashSet<>();
        List<ProjectFloor> checked = new ArrayList<>();
        for (int index = 0; index < floors.size(); index++) {
            ProjectFloor floor = floors.get(index);
            String path = "floors[" + index + "]";
            if (floor.id() == null || floor.id().isBlank() || floor.id().length() > 64 || !ids.add(floor.id())) {
                throw new ResponseStatusException(BAD_REQUEST, path + ".id가 비었거나 중복되었습니다.");
            }
            if (floor.name() == null || floor.name().isBlank() || !floor.name().strip().equals(floor.name())
                    || floor.name().length() > MAX_FLOOR_NAME) {
                throw new ResponseStatusException(BAD_REQUEST, path + ".name은 공백이 아닌 " + MAX_FLOOR_NAME + "자 이내여야 합니다.");
            }
            if (floor.height() == null || !Double.isFinite(floor.height()) || floor.height() < 0.5 || floor.height() > 20) {
                throw new ResponseStatusException(BAD_REQUEST, path + ".height는 0.5~20m여야 합니다.");
            }
            if (floor.elevation() == null || !Double.isFinite(floor.elevation()) || floor.elevation() < 0
                    || floor.elevation() > MAX_FLOORS * 20) {
                throw new ResponseStatusException(BAD_REQUEST, path + ".elevation이 범위를 벗어났습니다.");
            }
            if (index == 0) {
                if (floor.room() != null || floor.furniture() != null) {
                    throw new ResponseStatusException(BAD_REQUEST, "첫 층의 공간과 가구는 room과 furniture에 보냅니다.");
                }
                checked.add(floor);
            } else {
                checked.add(new ProjectFloor(floor.id(), floor.name(), floor.elevation(), floor.height(), floor.room(),
                        floor.furniture() == null ? List.of() : new ArrayList<>(floor.furniture())));
            }
        }
        return checked;
    }

    // IDs are unique within a floor. A legacy transfer can inherit options only when
    // the same ID identifies exactly one original and one destination in the house.
    private Map<String, FurnitureItem> uniqueTransferSources(Map<String, List<FurnitureItem>> previous,
                                                               List<List<FurnitureItem>> requested) {
        var sources = new HashMap<String, FurnitureItem>();
        var ambiguous = new HashSet<String>();
        for (var floor : previous.values()) for (var item : floor)
            if (sources.put(item.id(), item) != null) ambiguous.add(item.id());
        var destinations = new HashSet<String>();
        for (var floor : requested) for (var item : floor)
            if (!destinations.add(item.id())) ambiguous.add(item.id());
        sources.keySet().removeAll(ambiguous);
        return sources;
    }

    private List<FurnitureItem> preserveStoredOptions(List<FurnitureItem> previous, List<FurnitureItem> requested) {
        return preserveStoredOptions(previous, requested, Map.of());
    }

    private List<FurnitureItem> preserveStoredOptions(List<FurnitureItem> previous, List<FurnitureItem> requested,
                                                       Map<String, FurnitureItem> transferSources) {
        var remaining = new HashMap<String, FurnitureItem>();
        for (var item : previous) remaining.put(item.id(), item);
        var next = new ArrayList<FurnitureItem>(requested.size());
        for (var request : requested) {
            var original = remaining.remove(request.id());
            var item = request.withStoredReflections(original != null ? original : transferSources.get(request.id()));
            if (original == null) {
                next.add(item);
                continue;
            }
            boolean sameModel = original.catalogId().equals(item.catalogId()) && Objects.equals(original.size(), item.size());
            boolean flipped = Boolean.TRUE.equals(item.flipX()) != Boolean.TRUE.equals(original.flipX())
                    || Boolean.TRUE.equals(item.flipZ()) != Boolean.TRUE.equals(original.flipZ());
            if (original.lockEnabled() && (flipped || !sameModel || !original.x().equals(item.x())
                    || !original.z().equals(item.z()) || !original.rotation().equals(item.rotation()))) {
                throw new ResponseStatusException(BAD_REQUEST, "잠긴 가구는 먼저 잠금을 풀고 이동하거나 회전해 주세요.");
            }
            // Older clients omit options when saving a neighboring item.
            Boolean locked = item.locked() != null ? item.locked() : original.locked();
            String variant = item.variantId();
            if (variant == null && sameModel && original.color().equalsIgnoreCase(item.color())) variant = original.variantId();
            next.add(new FurnitureItem(item.id(), item.catalogId(), item.name(), item.category(), item.x(), item.z(),
                    item.rotation(), item.color(), locked, variant, item.size(), item.flipX(), item.flipZ(), item.modelCatalogId()));
        }
        if (remaining.values().stream().anyMatch(FurnitureItem::lockEnabled)) {
            throw new ResponseStatusException(BAD_REQUEST, "잠긴 가구는 먼저 잠금을 풀고 삭제해 주세요.");
        }
        return next;
    }

    @Transactional
    public RenovationProject saveRoom(String id, RoomModel room, Long expectedRevision) {
        RenovationProject project = lock(id, expectedRevision);
        roomModelValidator.validate(room);
        RenovationProject updated = new RenovationProject(project.id(), project.ownerId(), project.name(),
                project.roomType(), project.dimensions(), room, project.floorPlan(), project.furniture(), Instant.now(), project.revision() + 1, project.floors());
        projectRepository.replaceRoom(updated);
        return updated;
    }

    @Transactional
    public RenovationProject saveRoom(String id, RoomModel room, Long revision, String floorId) {
        if (floorId == null) return saveRoom(id, room, revision);
        var stored = lock(id, revision);
        int index = floorIndex(stored, floorId);
        if (index == 0) return saveRoom(id, room, revision);
        roomModelValidator.validate(room);
        var floors = (ArrayNode) stored.floors().deepCopy();
        ((ObjectNode) floors.get(index)).set("room", objectMapper.valueToTree(room));
        return replaceUpperFloors(stored, floors);
    }

    private int floorIndex(RenovationProject project, String id) {
        if (id == null) return 0;
        if (project.floors() != null) {
            for (int i = 0; i < project.floors().size(); i++)
                if (id.equals(project.floors().get(i).path("id").asText())) return i;
        }
        throw new ResponseStatusException(BAD_REQUEST, "층을 찾을 수 없습니다.");
    }

    private RenovationProject onFloor(RenovationProject project, String id) {
        int index = floorIndex(project, id);
        if (index == 0) return project;
        var floor = objectMapper.treeToValue(project.floors().get(index), ProjectFloor.class);
        return new RenovationProject(project.id(), project.ownerId(), project.name(), project.roomType(),
                project.dimensions(), floor.room(), project.floorPlan(),
                floor.furniture() == null ? List.of() : floor.furniture(), project.updatedAt(), project.revision(), project.floors());
    }

    private RenovationProject saveFloorLayout(RenovationProject stored, String floorId, List<FurnitureItem> furniture) {
        int index = floorIndex(stored, floorId);
        if (index == 0) return saveLayout(stored.id(), furniture, stored.revision());
        furniturePlacementValidator.validateData(furniture);
        var floors = (ArrayNode) stored.floors().deepCopy();
        var target = (ObjectNode) floors.get(index);
        target.set("furniture", objectMapper.valueToTree(preserveStoredOptions(onFloor(stored, floorId).furniture(), furniture)));
        return replaceUpperFloors(stored, floors);
    }

    private RenovationProject replaceUpperFloors(RenovationProject stored, ArrayNode floors) {
        var updated = new RenovationProject(stored.id(), stored.ownerId(), stored.name(), stored.roomType(),
                stored.dimensions(), stored.room(), stored.floorPlan(), stored.furniture(), Instant.now(), stored.revision() + 1, floors);
        projectRepository.replaceUpperFloors(updated);
        return updated;
    }

    @Transactional
    public ChatCommandResponse applyCommand(String id, String message, String furnitureId, Long revision) {
        return applyCommand(id, message, furnitureId, revision, null);
    }

    @Transactional
    public ChatCommandResponse applyCommand(String id, String message, String furnitureId, Long expectedRevision, String floorId) {
        RenovationProject stored = lock(id, expectedRevision);
        RenovationProject project = onFloor(stored, floorId);
        ProjectInputLimits.message(message);
        LayoutCommandInterpreter.Interpretation interpretation = layoutCommandInterpreter.interpret(message, bounds(project));
        if (interpretation.requiresConfirmation()) {
            Instant now = Instant.now();
            Instant expiresAt = now.plus(PROPOSAL_TTL);
            String proposalId = UUID.randomUUID().toString();
            layoutProposalRepository.insert(new LayoutProposal(proposalId, id, currentUser.id(),
                    project.updatedAt(), project.revision(), interpretation.commands(), now, expiresAt, null, floorId));
            return new ChatCommandResponse(interpretation.reply(), List.of(), interpretation.commands(), true,
                    stored, proposalId, expiresAt, interpretation.commands(), List.of());
        }

        List<ResolvedCommand> resolved = new ArrayList<>();
        for (LayoutCommand command : interpretation.commands()) {
            if (command.type() == LayoutActionType.ADD) {
                resolved.add(new ResolvedCommand(command, null));
                continue;
            }
            if (furnitureId != null) {
                FurnitureItem target = project.furniture().stream()
                        .filter(item -> item.id().equals(furnitureId)).findFirst()
                        .orElseThrow(() -> new ResponseStatusException(BAD_REQUEST, "대상 가구를 찾을 수 없습니다."));
                resolved.add(new ResolvedCommand(command, target));
                continue;
            }
            List<FurnitureItem> matches = project.furniture().stream()
                    .filter(item -> item.catalogId().equals(command.catalogId())).toList();
            if (matches.isEmpty()) throw new ResponseStatusException(BAD_REQUEST, "대상 가구를 찾을 수 없습니다.");
            if (matches.size() > 1) {
                List<LayoutCandidate> candidates = matches.stream()
                        .map(item -> new LayoutCandidate(item.id(), item.name())).toList();
                return new ChatCommandResponse("어떤 가구를 대상으로 할지 선택해 주세요.", List.of(),
                        interpretation.commands(), false, stored, null, null, List.of(), candidates);
            }
            resolved.add(new ResolvedCommand(command, matches.get(0)));
        }

        List<FurnitureItem> next = new ArrayList<>(project.furniture());
        List<String> actions = new ArrayList<>();
        for (ResolvedCommand command : resolved) {
            applyResolvedCommand(next, command, actions);
        }
        if (actions.isEmpty()) {
            return new ChatCommandResponse(interpretation.reply(), List.of(), interpretation.commands(), false,
                    stored, null, null, List.of(), List.of());
        }

        furniturePlacementValidator.validate(project.dimensions(), project.room(), next);
        RenovationProject updated = saveFloorLayout(stored, floorId, next);
        return new ChatCommandResponse(
                String.join(", ", actions) + "했습니다. 3D 공간에서 위치를 직접 조절할 수 있어요.",
                actions, interpretation.commands(), false, updated, null, null, List.of(), List.of()
        );
    }

    @Transactional
    public ChatCommandResponse confirmCommand(String id, String proposalId) {
        RenovationProject stored = lock(id, null);
        LayoutProposal proposal = layoutProposalRepository.findById(proposalId)
                .filter(candidate -> candidate.projectId().equals(id) && candidate.ownerId().equals(currentUser.id()))
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "확인할 제안을 찾을 수 없습니다."));

        if (proposal.consumedAt() != null) {
            return alreadyProcessed(proposal, stored);
        }
        if (Instant.now().isAfter(proposal.expiresAt())) {
            throw new ResponseStatusException(CONFLICT, "제안이 만료되었습니다. 다시 요청해 주세요.");
        }
        if (proposal.baseRevision() == null || stored.revision() != proposal.baseRevision()) {
            throw new ResponseStatusException(CONFLICT, "그 사이 배치가 바뀌어 다시 요청해야 합니다.");
        }
        if (!layoutProposalRepository.tryConsume(proposalId, Instant.now())) {
            return alreadyProcessed(proposal, find(id));
        }

        RenovationProject project = onFloor(stored, proposal.floorId());
        List<FurnitureItem> next = new ArrayList<>(project.furniture());
        List<String> actions = new ArrayList<>();
        applyProposalCommands(next, proposal.commands(), actions);
        furniturePlacementValidator.validate(project.dimensions(), project.room(), next);
        RenovationProject updated = actions.isEmpty() ? stored : saveFloorLayout(stored, proposal.floorId(), next);
        return new ChatCommandResponse(String.join(", ", actions) + "했습니다.", actions, proposal.commands(),
                false, updated, proposal.proposalId(), proposal.expiresAt(), List.of(), List.of());
    }

    /**
     * Turns the intents a local model produced into a stored proposal. Nothing is applied here: the user must
     * confirm through {@link #confirmCommand}. Relative positions (MOVE, anchorQuery) wait for #62.
     */
    @Transactional
    public ChatCommandResponse proposeIntents(String id, JsonNode intents, Map<String, String> selections, Long revision) {
        return proposeIntents(id, intents, selections, revision, null);
    }

    @Transactional
    public ChatCommandResponse proposeIntents(String id, JsonNode intentJson, Map<String, String> selections,
                                              Long expectedRevision, String floorId) {
        RenovationProject stored = lock(id, expectedRevision);
        RenovationProject project = onFloor(stored, floorId);
        LocalLayoutIntent.Parsed parsed = LocalLayoutIntent.parseRequest(intentJson);
        if (parsed.rejection() != null) {
            // The model declined: nothing to confirm and nothing stored.
            return new ChatCommandResponse(parsed.rejection(), List.of(), List.of(), false, stored, null, null,
                    List.of(), List.of());
        }
        List<LocalLayoutIntent.Intent> intents = parsed.intents();
        Map<String, String> chosen = selections == null ? Map.of() : selections;
        RoomBounds bounds = bounds(project);
        List<LayoutCommand> commands = new ArrayList<>();
        // The layout as it would look after the commands so far, so later intents see earlier ones.
        List<FurnitureItem> working = new ArrayList<>(project.furniture());
        int synced = 0;
        for (int index = 0; index < intents.size(); index++) {
            LocalLayoutIntent.Intent intent = intents.get(index);
            switch (intent.type()) {
                case CLEAR -> commands.add(new LayoutCommand(LayoutActionType.CLEAR, null, null, null, null, null));
                case ADD -> {
                    JsonNode definition = furnitureRegistry.require(intent.catalogId());
                    if (intent.anchorQuery() != null) {
                        FurnitureItem template = new FurnitureItem("planned", intent.catalogId(),
                                definition.path("name").asString(), definition.path("category").asString(), 0.0, 0.0, 0.0,
                                definition.path("color").asString());
                        List<RelativePlacementPlanner.Placement> spots = relativePlacementPlanner.placeNew(
                                project.dimensions(), project.room(), working, template, intent.count(),
                                AnchorQuery.kind(intent.anchorQuery()), proximity(intent));
                        for (int copy = 0; copy < spots.size(); copy++) {
                            RelativePlacementPlanner.Placement spot = spots.get(copy);
                            commands.add(new LayoutCommand(LayoutActionType.ADD, intent.catalogId(),
                                    plannedId(working, project.revision(), intent.catalogId(), index, copy),
                                    spot.x(), spot.z(), spot.rotation()));
                        }
                        break;
                    }
                    double[] ratio = DEFAULT_ADD_RATIOS.getOrDefault(intent.catalogId(), new double[] {0.5, 0.5});
                    FurnitureItem template = new FurnitureItem("planned", intent.catalogId(),
                            definition.path("name").asString(), definition.path("category").asString(), 0.0, 0.0, 0.0,
                            definition.path("color").asString());
                    // A taken default spot moves to the nearest free one; copies of this request see each other.
                    List<FurnitureItem> layout = new ArrayList<>(working);
                    for (int copy = 0; copy < intent.count(); copy++) {
                        double shift = copy * (definition.path("width").doubleValue() + 0.1);
                        RelativePlacementPlanner.Placement spot = relativePlacementPlanner.placeNear(
                                project.dimensions(), project.room(), layout, template,
                                Math.round((bounds.width() * ratio[0] + shift) * 100) / 100.0,
                                Math.round(bounds.depth() * ratio[1] * 100) / 100.0);
                        String plannedId = plannedId(working, project.revision(), intent.catalogId(), index, copy);
                        commands.add(new LayoutCommand(LayoutActionType.ADD, intent.catalogId(), plannedId,
                                spot.x(), spot.z(), spot.rotation()));
                        layout.add(new FurnitureItem(plannedId, intent.catalogId(), template.name(),
                                template.category(), spot.x(), spot.z(), (double) spot.rotation(), template.color()));
                    }
                }
                default -> {
                    List<FurnitureItem> matches = working.stream()
                            .filter(item -> matchesQuery(item, intent.targetQuery())).toList();
                    String picked = chosen.get(String.valueOf(index));
                    FurnitureItem target;
                    if (picked != null) {
                        target = matches.stream().filter(item -> item.id().equals(picked)).findFirst()
                                .orElseThrow(() -> new ResponseStatusException(BAD_REQUEST, "선택한 가구가 대상이 아닙니다."));
                    } else if (matches.isEmpty()) {
                        throw new ResponseStatusException(BAD_REQUEST, "대상 가구를 찾을 수 없습니다: " + intent.targetQuery());
                    } else if (matches.size() > 1) {
                        List<LayoutCandidate> candidates = matches.stream()
                                .map(item -> new LayoutCandidate(item.id(), item.name())).toList();
                        return new ChatCommandResponse((index + 1) + "번째 명령의 대상을 선택해 주세요.", List.of(), List.of(),
                                false, stored, null, null, List.of(), candidates);
                    } else {
                        target = matches.get(0);
                    }
                    if (intent.type() == LocalLayoutIntent.Type.MOVE) {
                        if (intent.anchorQuery() == null) {
                            throw new LayoutIntentException("NO_ANCHOR", "이동할 위치의 기준(창문이나 문)이 필요합니다.");
                        }
                        RelativePlacementPlanner.Placement spot = relativePlacementPlanner.moveExisting(
                                project.dimensions(), project.room(), working, target,
                                AnchorQuery.kind(intent.anchorQuery()), proximity(intent));
                        commands.add(new LayoutCommand(LayoutActionType.MOVE, target.catalogId(), target.id(),
                                spot.x(), spot.z(), null));
                        break;
                    }
                    Integer rotation = null;
                    if (intent.type() == LocalLayoutIntent.Type.ROTATE) {
                        if (intent.rotation() != Math.rint(intent.rotation())) {
                            throw new ResponseStatusException(BAD_REQUEST, "회전은 정수 각도만 지원합니다.");
                        }
                        rotation = (int) Math.rint(intent.rotation());
                    }
                    commands.add(new LayoutCommand(LayoutActionType.valueOf(intent.type().name()),
                            target.catalogId(), target.id(), null, null, rotation));
                }
            }
            applyProposalCommands(working, commands.subList(synced, commands.size()), new ArrayList<>());
            synced = commands.size();
        }

        // Dry run: reject a proposal that would not be applicable, then store it for the one-time confirm.
        List<FurnitureItem> next = new ArrayList<>(project.furniture());
        List<String> actions = new ArrayList<>();
        applyProposalCommands(next, commands, actions);
        furniturePlacementValidator.validate(project.dimensions(), project.room(), next);

        Instant now = Instant.now();
        Instant expiresAt = now.plus(PROPOSAL_TTL);
        String proposalId = UUID.randomUUID().toString();
        layoutProposalRepository.insert(new LayoutProposal(proposalId, id, currentUser.id(),
                project.updatedAt(), project.revision(), commands, now, expiresAt, null, floorId));
        return new ChatCommandResponse(String.join(", ", actions) + " 내용을 확인해 주세요.", List.of(), commands, true,
                stored, proposalId, expiresAt, commands, List.of());
    }

    private static final Map<String, double[]> DEFAULT_ADD_RATIOS = Map.of(
            "sofa-cloud", new double[] {0.24, 0.67}, "table-oak", new double[] {0.54, 0.48},
            "chair-shell", new double[] {0.68, 0.34}, "plant-olive", new double[] {0.84, 0.74});

    private static RelativePlacementPlanner.Proximity proximity(LocalLayoutIntent.Intent intent) {
        return intent.relation() == LocalLayoutIntent.Relation.FAR_FROM
                ? RelativePlacementPlanner.Proximity.FAR_FROM : RelativePlacementPlanner.Proximity.NEAR;
    }

    /**
     * Added furniture gets its id when the proposal is made, so the dry run, later intents of the same request
     * and the confirm all see the same id. It depends only on the project revision and the intent position, so
     * asking again after choosing a candidate produces the same id.
     */
    private static String plannedId(List<FurnitureItem> layout, long revision, String catalogId, int index, int copy) {
        String id = "%s-r%d-%d-%d".formatted(catalogId, revision, index, copy);
        while (true) {
            String candidate = id;
            if (layout.stream().noneMatch(item -> item.id().equals(candidate))) return candidate;
            id = id + "x";
        }
    }

    private static boolean matchesQuery(FurnitureItem item, String query) {
        String q = compact(query);
        String name = compact(item.name());
        return name.contains(q) || q.contains(name) || q.contains(compact(item.category()))
                || q.equals(compact(item.catalogId()));
    }

    private static String compact(String value) {
        return value.replace(" ", "").toLowerCase(Locale.ROOT);
    }

    /** Applies stored proposal commands; shared by the dry run and the confirm so both behave the same. */
    private void applyProposalCommands(List<FurnitureItem> next, List<LayoutCommand> commands, List<String> actions) {
        for (LayoutCommand command : commands) {
            switch (command.type()) {
                case CLEAR -> {
                    boolean hasLocked = next.stream().anyMatch(FurnitureItem::lockEnabled);
                    boolean removed = next.removeIf(item -> !item.lockEnabled());
                    if (removed || !hasLocked) actions.add(hasLocked ? "잠금이 풀린 가구 삭제" : "전체 삭제");
                }
                case ADD -> {
                    JsonNode definition = furnitureRegistry.require(command.catalogId());
                    FurnitureItem item = furniture(command.furnitureId() != null ? command.furnitureId() : unique(command.catalogId()),
                            command.catalogId(),
                            definition.path("name").asString(), definition.path("category").asString(),
                            command.x(), command.z(), command.rotation() == null ? 0 : command.rotation(),
                            definition.path("color").asString());
                    next.add(item);
                    actions.add(item.name() + " 배치");
                }
                case REMOVE, ROTATE -> {
                    FurnitureItem target = next.stream().filter(item -> item.id().equals(command.furnitureId()))
                            .findFirst().orElseThrow(() -> new ResponseStatusException(BAD_REQUEST, "대상 가구를 찾을 수 없습니다."));
                    requireUnlocked(target);
                    if (command.type() == LayoutActionType.REMOVE) {
                        next.remove(target);
                        actions.add(target.name() + " 삭제");
                    } else {
                        next.set(next.indexOf(target), target.rotated(command.rotation().doubleValue()));
                        actions.add(target.name() + " 회전");
                    }
                }
                case MOVE -> {
                    FurnitureItem target = next.stream().filter(item -> item.id().equals(command.furnitureId()))
                            .findFirst().orElseThrow(() -> new ResponseStatusException(BAD_REQUEST, "대상 가구를 찾을 수 없습니다."));
                    requireUnlocked(target);
                    next.set(next.indexOf(target), target.moved(command.x(), command.z()));
                    actions.add(target.name() + " 이동");
                }
            }
        }
    }

    private static void requireUnlocked(FurnitureItem target) {
        if (target.lockEnabled()) {
            throw new ResponseStatusException(BAD_REQUEST, "잠긴 가구는 바꿀 수 없습니다.");
        }
    }

    private ChatCommandResponse alreadyProcessed(LayoutProposal proposal, RenovationProject project) {
        return new ChatCommandResponse("이미 처리된 요청입니다.", List.of(), proposal.commands(), false, project,
                proposal.proposalId(), proposal.expiresAt(), List.of(), List.of());
    }

    private void applyResolvedCommand(List<FurnitureItem> next, ResolvedCommand command, List<String> actions) {
        LayoutCommand original = command.command();
        switch (original.type()) {
            case ADD -> {
                FurnitureItem item = furniture(unique(original.catalogId()), original.catalogId(),
                        displayName(original.catalogId()), category(original.catalogId()),
                        original.x(), original.z(), original.rotation(), color(original.catalogId()));
                next.add(item);
                actions.add(item.name() + " 배치");
            }
            case REMOVE -> {
                next.remove(command.target());
                actions.add(command.target().name() + " 삭제");
            }
            case MOVE -> {
                FurnitureItem target = command.target();
                next.set(next.indexOf(target), target.moved(original.x(), original.z()));
                actions.add(target.name() + " 이동");
            }
            case ROTATE -> {
                FurnitureItem target = command.target();
                next.set(next.indexOf(target), target.rotated(original.rotation().doubleValue()));
                actions.add(target.name() + " 회전");
            }
            case CLEAR -> { /* CLEAR only ever reaches the confirm flow. */ }
        }
    }

    /** Pairs an interpreted command with the concrete furniture it targets, resolved before anything is mutated. */
    private record ResolvedCommand(LayoutCommand command, FurnitureItem target) {}

    private static String displayName(String catalogId) {
        return switch (catalogId) {
            case "sofa-cloud" -> "클라우드 소파";
            case "table-oak" -> "오크 테이블";
            case "chair-shell" -> "셸 체어";
            case "plant-olive" -> "올리브 화분";
            default -> catalogId;
        };
    }

    private static String category(String catalogId) {
        return switch (catalogId) {
            case "sofa-cloud" -> "소파";
            case "table-oak" -> "테이블";
            case "chair-shell" -> "의자";
            default -> "장식";
        };
    }

    private static String color(String catalogId) {
        return switch (catalogId) {
            case "sofa-cloud" -> "#D8C8B8";
            case "table-oak" -> "#B98958";
            case "chair-shell" -> "#4A665A";
            default -> "#69805E";
        };
    }

    private RenovationProject copy(RenovationProject project, FloorPlan floorPlan, List<FurnitureItem> furniture) {
        return new RenovationProject(
                project.id(), project.ownerId(), project.name(), project.roomType(), project.dimensions(),
                project.room(), floorPlan, furniture, Instant.now(), project.revision() + 1, project.floors());
    }

    private RenovationProject lock(String id, Long expectedRevision) {
        RenovationProject project = projectRepository.lockById(id).filter(this::owned)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "프로젝트를 찾을 수 없습니다."));
        if (expectedRevision != null && expectedRevision != project.revision()) {
            throw new ResponseStatusException(CONFLICT, "프로젝트가 변경되었습니다. 최신 상태를 불러와 주세요.");
        }
        return project;
    }

    private static RoomBounds bounds(RenovationProject project) {
        if (project.room() != null && project.room().bounds() != null) return project.room().bounds();
        return new RoomBounds(project.dimensions().width(), project.dimensions().depth());
    }

    private boolean owned(RenovationProject project) {
        return project.ownerId().equals(currentUser.id());
    }

    private static FurnitureItem furniture(String id, String catalogId, String name, String category,
                                           double x, double z, double rotation, String color) {
        return new FurnitureItem(id, catalogId, name, category, x, z, rotation, color);
    }

    private static String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private void cleanupStoredFile(String objectKey, Throwable original) {
        try {
            floorPlanStorage.delete(objectKey);
        } catch (IOException cleanupFailure) {
            original.addSuppressed(cleanupFailure);
        }
    }
}
