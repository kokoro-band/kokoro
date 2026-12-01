package com.kokoro.room;

import com.kokoro.room.config.FlywayConfig;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.exception.FlywayValidateException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import javax.sql.DataSource;
import static org.junit.jupiter.api.Assertions.*;

class DraftSchemaMigrationTest {
    @TempDir Path sourceScripts;

    private DataSource database(String name) {
        return new DriverManagerDataSource(SharedPostgres.jdbcUrl(name), SharedPostgres.username(), SharedPostgres.password());
    }

    private void installOriginal(DataSource data, Set<String> omittedVersions, boolean changedChecksum) throws Exception {
        var files = new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/V*__*.sql");
        for (var file : files) {
            String name = file.getFilename();
            var version = name.substring(1, name.indexOf("__"));
            if (Integer.parseInt(version) > 16 || omittedVersions.contains(version)) continue;
            byte[] bytes = file.getContentAsByteArray();
            var target = sourceScripts.resolve(name);
            Files.write(target, bytes);
            if (changedChecksum && version.equals("14"))
                Files.writeString(target, "-- original checksum differs\n" + new String(bytes, StandardCharsets.UTF_8));
        }
        Flyway.configure().dataSource(data).locations("filesystem:" + sourceScripts).load().migrate();
    }

    @Test
    void keepsOriginalFloorAndFurnitureDataWhileInstallingSignupReflectionsAndPhotoModel() throws Exception {
        var data = database("draft_schema_v16");
        installOriginal(data, Set.of("12"), false);
        var jdbc = new JdbcTemplate(data);
        var history = "SELECT version, checksum, installed_rank FROM flyway_schema_history WHERE version::int <= 16 AND version <> '12' ORDER BY installed_rank";
        var before = jdbc.queryForList(history);
        jdbc.update("""
                INSERT INTO projects (id,owner_id,name,room_type,width,depth,height,room,floors,updated_at)
                VALUES ('home','original-owner','원래 집','거실',6,5,2.4,'{"rooms":[{"finish":{"floor":"walnut-plank"}}]}',
                    '[{"id":"first"},{"id":"second","room":{"rooms":[{"finish":{"wall":"wood-panel"}}]},"furniture":[{"id":"my-desk"}]}]',now())
                """);
        jdbc.update("""
                INSERT INTO furniture_items (project_id,id,catalog_id,name,category,x,z,rotation,color,item_order,locked,variant_id)
                VALUES ('home','chair','chair-shell','의자','의자',2,2,45,'#445566',0,true,'source-variant')
                """);
        var layout = jdbc.queryForMap("SELECT owner_id,room::text,floors::text FROM projects WHERE id='home'");
        var furniture = jdbc.queryForMap("SELECT * FROM furniture_items WHERE project_id='home'");
        var config = new FlywayConfig();
        config.flyway(data).migrate();
        config.flyway(data).validate();
        assertEquals(0, config.flyway(data).migrate().migrationsExecuted);
        assertEquals(before, jdbc.queryForList(history));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='12' AND success", Integer.class));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM app_users", Integer.class));
        assertEquals(layout, jdbc.queryForMap("SELECT owner_id,room::text,floors::text FROM projects WHERE id='home'"));
        var upgraded = jdbc.queryForMap("SELECT * FROM furniture_items WHERE project_id='home'");
        assertTrue(upgraded.containsKey("flip_x") && upgraded.containsKey("flip_z"));
        assertNull(upgraded.remove("flip_x"));
        assertNull(upgraded.remove("flip_z"));
        assertTrue(upgraded.containsKey("model_catalog_id"));
        assertNull(upgraded.remove("model_catalog_id"));
        assertEquals(furniture, upgraded);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='18' AND success", Integer.class));
    }

    @Test
    void installsSignupAlongsideANewRepeatableWithoutRewritingPreviousMigrations() throws Exception {
        var data = database("draft_schema_repeatable");
        installOriginal(data, Set.of("12"), false);
        var jdbc = new JdbcTemplate(data);
        var originalHistory = "SELECT version, checksum, installed_rank FROM flyway_schema_history WHERE installed_rank <= (SELECT installed_rank FROM flyway_schema_history WHERE version = '16') ORDER BY installed_rank";
        var before = jdbc.queryForList(originalHistory);
        // Only this test sees a newly released repeatable in the application's migration path.
        var extraClasspath = sourceScripts.resolve("release");
        var migrations = Files.createDirectories(extraClasspath.resolve("db/migration"));
        Files.writeString(migrations.resolve("V100000__new_project_marker_table.sql"),
                "CREATE TABLE new_project_marker (project_id varchar(64) PRIMARY KEY)");
        Files.writeString(migrations.resolve("R__new_project_marker.sql"),
                "INSERT INTO new_project_marker VALUES ('seed') ON CONFLICT DO NOTHING");
        var thread = Thread.currentThread();
        var originalLoader = thread.getContextClassLoader();
        try (var loader = new URLClassLoader(new URL[]{extraClasspath.toUri().toURL()}, originalLoader)) {
            thread.setContextClassLoader(loader);
            var config = new FlywayConfig();
            config.flyway(data).migrate();
            config.flyway(data).validate();
            assertEquals(0, config.flyway(data).migrate().migrationsExecuted);
            assertEquals(before, jdbc.queryForList(originalHistory));
            assertNotNull(jdbc.queryForObject("SELECT to_regclass('app_users')::text", String.class));
            assertEquals("seed", jdbc.queryForObject("SELECT project_id FROM new_project_marker", String.class));
        } finally {
            thread.setContextClassLoader(originalLoader);
        }
    }

    @Test
    void keepsExistingAccountAndHashWhenUpgradingTheCurrentStudio() {
        var data = database("studio_schema_v13");
        Flyway.configure().dataSource(data).target("13").load().migrate();
        var jdbc = new JdbcTemplate(data);
        jdbc.update("INSERT INTO app_users (username, password_hash) VALUES ('original-account','stored-test-hash')");
        var account = jdbc.queryForMap("SELECT * FROM app_users WHERE username = 'original-account'");
        var config = new FlywayConfig();
        config.flyway(data).migrate();
        assertEquals(5, jdbc.queryForObject(
                "SELECT count(*) FROM flyway_schema_history WHERE version IN ('14', '15', '16', '17', '18') AND success",
                Integer.class));
        assertEquals(account, jdbc.queryForMap("SELECT * FROM app_users WHERE username = 'original-account'"));
        config.flyway(data).validate();
        assertEquals(0, config.flyway(data).migrate().migrationsExecuted);
    }

    @Test
    void refusesAnAdditionalMissingMigrationWithoutCreatingAccounts() throws Exception {
        var data = database("draft_schema_two_gaps");
        installOriginal(data, Set.of("12", "15"), false);
        assertThrows(FlywayValidateException.class, () -> new FlywayConfig().flyway(data).migrate());
        assertNull(new JdbcTemplate(data).queryForObject("SELECT to_regclass('app_users')::text", String.class));
    }

    @Test
    void refusesAChangedChecksumWithoutRecordingSignup() throws Exception {
        var data = database("draft_schema_checksum");
        installOriginal(data, Set.of("12"), true);
        assertThrows(FlywayValidateException.class, () -> new FlywayConfig().flyway(data).migrate());
        assertNull(new JdbcTemplate(data).queryForObject("SELECT to_regclass('app_users')::text", String.class));
    }
}
