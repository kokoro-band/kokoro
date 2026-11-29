package com.kokoro.room.config;

import java.util.Arrays;
import javax.sql.DataSource;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationState;
import org.flywaydb.core.api.MigrationVersion;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class FlywayConfig {
    @Bean(initMethod = "migrate")
    public Flyway flyway(DataSource dataSource) {
        var standard = Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .load();
        var info = standard.info();
        var current = info.current();
        var originalVersion = MigrationVersion.fromVersion("16");
        if (current != null && originalVersion.equals(current.getVersion())) {
            var incomplete = Arrays.stream(info.all())
                    .filter(migration -> migration.getVersion() == null
                            ? migration.getState() != MigrationState.PENDING || migration.getInstalledRank() != null
                            : migration.getVersion().compareTo(originalVersion) <= 0)
                    .filter(migration -> migration.getState() != MigrationState.SUCCESS)
                    .toList();
            if (incomplete.size() == 1 && incomplete.get(0).getState() == MigrationState.IGNORED
                    && MigrationVersion.fromVersion("12").equals(incomplete.get(0).getVersion())) {
                // The original floors release reached V16 before the signup migration.
                // Only V12 can run out of order. New releases and repeatables run in their usual order.
                Flyway.configure().configuration(standard.getConfiguration())
                        .outOfOrder(true).load().migrate();
            }
        }
        return standard;
    }
}
