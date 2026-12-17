package org.tctalent.server.integration.helper;

import java.io.File;
import java.io.IOException;
import java.util.concurrent.atomic.AtomicInteger;
import lombok.extern.slf4j.Slf4j;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;
import org.testcontainers.utility.TestcontainersConfiguration;

/**
 * One PostgreSQL container and one dump restore per test JVM. The container is managed
 * manually rather than by the class-scoped JUnit Testcontainers extension; Testcontainers
 * removes it at JVM exit. A read-only template snapshot is taken before any test connects.
 */
@Slf4j
public final class PostgresTestContainer {

  private static final String DB_NAME = "tctalent";
  private static final String DB_USER = "tctalent";
  private static final String DB_PASSWORD = "tctalent";
  private static final String TEMPLATE_NAME = "tc_test_template";
  public static final String DEFAULT_DUMP_PATH = "/dump.sql";
  public static final String ENV_DUMP_PATH_KEY = "testcontainers.dump.location";
  public static final String ENV_CONTAINER_MOUNT_KEY = "testcontainers.container.mount";

  private static final PostgreSQLContainer container =
      new PostgreSQLContainer("pgvector/pgvector:0.8.0-pg17")
          .withDatabaseName(DB_NAME)
          .withUsername(DB_USER)
          .withPassword(DB_PASSWORD);

  private static final AtomicInteger freshDatabaseIds = new AtomicInteger();
  private static int dumpRestoreCount;

  private PostgresTestContainer() {
  }

  /**
   * Java class initialization is synchronized and runs at most once. A failed restore
   * poisons this holder rather than allowing another class to reuse a partial database.
   */
  private static final class Initialized {
    private static final PostgreSQLContainer INSTANCE = initialize();
  }

  private static PostgreSQLContainer initialize() {
    try {
      File dump = new File(getDumpPath());
      if (!dump.isFile() || !dump.canRead()) {
        throw new IllegalStateException("Dump file missing or unreadable: " + dump.getAbsolutePath());
      }

      container.start();
      // The PostgreSQL image creates DB_NAME and its owner from the container configuration.
      container.copyFileToContainer(MountableFile.forHostPath(dump.getAbsolutePath()),
          getContainerMountPath());
      long start = System.nanoTime();
      // Keep the existing dump format/import semantics; TC-1544 owns strict SQL validation.
      checkResult("Import dump.sql", container.execInContainer("psql", "-d", DB_NAME,
          "-U", DB_USER, "-f", getContainerMountPath()));
      dumpRestoreCount++;
      log.info("Dump import completed successfully (restore #{}, {} ms)", dumpRestoreCount,
          (System.nanoTime() - start) / 1_000_000);

      // Snapshot the restored database before Spring/Flyway or any test can modify it.
      executeSql("CREATE DATABASE " + TEMPLATE_NAME + " TEMPLATE " + DB_NAME);
      executeSql("ALTER DATABASE " + TEMPLATE_NAME + " ALLOW_CONNECTIONS false");
      return container;
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("Interrupted while initializing integration database", e);
    } catch (IOException e) {
      throw new IllegalStateException("Could not initialize integration database", e);
    }
  }

  static String sharedJdbcUrl() {
    return Initialized.INSTANCE.getJdbcUrl();
  }

  /** Creates an independent database from the original dump without running psql -f again. */
  static String freshJdbcUrl() {
    String sharedUrl = sharedJdbcUrl();
    String databaseName = "tc_test_isolated_" + freshDatabaseIds.incrementAndGet();
    try {
      executeSql("CREATE DATABASE " + databaseName + " TEMPLATE " + TEMPLATE_NAME);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("Interrupted while cloning integration database", e);
    } catch (IOException e) {
      throw new IllegalStateException("Could not clone integration database", e);
    }
    return sharedUrl.replace("/" + DB_NAME, "/" + databaseName);
  }

  static String username() {
    return DB_USER;
  }

  static String password() {
    return DB_PASSWORD;
  }

  static boolean isRunning() {
    return container.isRunning();
  }

  static int dumpRestoreCount() {
    sharedJdbcUrl();
    return dumpRestoreCount;
  }

  private static void executeSql(String sql) throws IOException, InterruptedException {
    // Connect to the maintenance database, not the source database being cloned.
    checkResult(sql, container.execInContainer("psql", "-d", "postgres", "-U", DB_USER,
        "-v", "ON_ERROR_STOP=1", "-c", sql));
  }

  private static void checkResult(String operation, ExecResult result) throws IOException {
    if (result.getExitCode() != 0) {
      throw new IOException(operation + " failed (exit " + result.getExitCode() + "): "
          + result.getStderr());
    }
  }

  private static String getDumpPath() {
    return TestcontainersConfiguration.getInstance()
        .getEnvVarOrProperty(ENV_DUMP_PATH_KEY, DEFAULT_DUMP_PATH);
  }

  private static String getContainerMountPath() {
    return TestcontainersConfiguration.getInstance()
        .getEnvVarOrProperty(ENV_CONTAINER_MOUNT_KEY,
            "ERROR: Container mount path not defined");
  }
}
