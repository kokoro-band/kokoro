package com.kokoro.room.project;

import com.kokoro.room.security.CurrentUser;
import org.springframework.boot.context.event.ApplicationStartedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.time.Instant;
import java.util.List;

import static com.kokoro.room.project.ProjectModels.*;

@Component
public class StarterHomeInitializer {
    private final JdbcTemplate jdbc;
    private final ProjectRepository projects;
    private final FurnitureRegistry catalog;
    private final CurrentUser user;
    private final ObjectMapper mapper;

    public StarterHomeInitializer(JdbcTemplate jdbc, ProjectRepository projects, FurnitureRegistry catalog,
                                  CurrentUser user, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.projects = projects;
        this.catalog = catalog;
        this.user = user;
        this.mapper = mapper;
    }

    @EventListener(ApplicationStartedEvent.class)
    @Transactional
    public void ensureExample() throws IOException {
        StarterHome starter;
        try (var input = StarterHomeInitializer.class.getResourceAsStream("/contracts/starter-home.json")) {
            if (input == null) throw new IllegalStateException("예제 집 파일을 찾지 못했습니다.");
            starter = mapper.readValue(input, StarterHome.class);
        }
        // Claim the seed in the same transaction as its rows, also across concurrent starts.
        int claimed = jdbc.update("INSERT INTO sample_project_seeds (project_id) VALUES (?) ON CONFLICT DO NOTHING",
                starter.id());
        if (claimed == 0 || projects.findById(starter.id()).isPresent()) return;

        RoomModel room = starter.room();
        var dimensions = new Dimensions(room.bounds().width(), room.bounds().depth(), room.wallHeight());
        var furniture = starter.furniture().stream().map(placement -> {
            var product = catalog.require(placement.catalogId());
            return new FurnitureItem(placement.id(), placement.catalogId(), product.path("name").asString(),
                    product.path("category").asString(), placement.x(), placement.z(), placement.rotation(),
                    product.path("color").asString());
        }).toList();
        var now = Instant.now();
        var plan = new FloorPlan("sample-floor-plan.pdf", 842_000, ConversionStatus.READY, 100, now,
                null, null, null, null, false);
        var sample = new RenovationProject(starter.id(), user.id(), starter.name(), starter.roomType(),
                dimensions, room, plan, furniture, now, 0);
        projects.insert(sample);
    }

    private record StarterHome(String id, String name, String roomType, RoomModel room, List<Placement> furniture) {}
    private record Placement(String id, String catalogId, double x, double z, double rotation) {}
}
