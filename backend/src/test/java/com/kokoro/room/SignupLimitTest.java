package com.kokoro.room;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("demo")
@Testcontainers
class SignupLimitTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");
    @TempDir static Path storage;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("app.floor-plan-storage-root", () -> storage.toString());
        registry.add("app.security.demo.jwt-secret", () -> "signup-limit-signing-key-0123456789abcdef");
        registry.add("app.security.demo.accounts", () -> "kokoro-demo:" + new BCryptPasswordEncoder().encode("demo-pass-1"));
        registry.add("app.security.demo.max-users", () -> "2");
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean com.kokoro.room.project.FloorPlanJobDispatcher dispatcher;

    @AfterEach
    void clearRegisteredAccounts() {
        jdbc.update("DELETE FROM app_users");
    }

    @Test
    void concurrentRegistrationsShareTheLastAvailableSlot() throws Exception {
        mvc.perform(signup("existing-user")).andExpect(status().isCreated());
        var start = new CyclicBarrier(2);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var first = pool.submit(registerAtBarrier("first-user", start));
            var second = pool.submit(registerAtBarrier("second-user", start));

            assertThat(List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(201, 429);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM app_users", Integer.class)).isEqualTo(2);
        } finally {
            pool.shutdownNow();
        }
    }

    private Callable<Integer> registerAtBarrier(String username, CyclicBarrier start) {
        return () -> {
            start.await(10, TimeUnit.SECONDS);
            return mvc.perform(signup(username)).andReturn().getResponse().getStatus();
        };
    }

    @Test
    void signingUpStopsWhenTheAccountLimitIsReached() throws Exception {
        mvc.perform(signup("first-user")).andExpect(status().isCreated());
        mvc.perform(signup("second-user")).andExpect(status().isCreated());

        mvc.perform(signup("third-user")).andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.detail", containsString("가득")));
        // Existing accounts are not affected.
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"first-user\",\"password\":\"correct-horse\"}")).andExpect(status().isOk());
    }

    private org.springframework.test.web.servlet.RequestBuilder signup(String username) {
        return post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\",\"password\":\"correct-horse\"}");
    }
}
