package org.tctalent.server.integration.helper;

import java.io.File;
import java.io.IOException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;
import org.testcontainers.utility.TestcontainersConfiguration;

/**
 * Provides a reusable PostgreSQL Testcontainer instance preloaded with a SQL dump.
 * This setup ensures the database is ready with expected schema and data before
 * Spring Boot initializes.
 *
 * The dump is restored once per test JVM, into a newly created database. Test classes share
 * that database afterwards, so tests which commit data must clean it up, and tests must not
 * depend on sequence values. A test class which needs a pristine database can be annotated
 * with {@link FreshDatabase}.
 *
 * Configuration Notes:
 * - Requires `testcontainers.properties` to be on the classpath.
 * - Set `TCTALENT_DB_HOME` or override via `testcontainers.dump.location`.
 * - Ensure the SQL dump path starts with a `/` (e.g., `/my-dump.sql`).
 */
@Slf4j
public class PostgresTestContainer {

  private static final String DB_NAME = "tctalent";
  private static final String DB_USER = "tctalent";
  private static final String DB_PASSWORD = "tctalent";
  public static final String DEFAULT_DUMP_PATH = "/dump.sql";
  public static final String ENV_DUMP_PATH_KEY = "testcontainers.dump.location";
  public static final String ENV_CONTAINER_MOUNT_KEY = "testcontainers.container.mount";

  @Container
  public static final PostgreSQLContainer container = new PostgreSQLContainer(getImage())
      .withDatabaseName(DB_NAME)
      .withUsername(DB_USER)
      .withPassword(DB_PASSWORD)
      .withReuse(true)
      .withCreateContainerCmdModifier(cmd -> cmd.withName("tc-postgres-integration"));

  static {
    log.info("Initializing PostgreSQL Testcontainer...");
    log.info("Using dump path: {}", getDumpPath());
    log.info("Mount path inside container: {}", getContainerMountPath());
  }

  /**
   * Whether dump.sql has been restored in this JVM. The dump is restored at most once per test
   * run, unless a test class asks for a fresh database - see {@link FreshDatabase}.
   */
  private static boolean dumpRestored;

  /**
   * Starts the PostgreSQL container, if needed, and restores dump.sql into a new database the
   * first time it is called in this JVM. Later calls do nothing.
   */
  public static void startContainer() throws IOException, InterruptedException {
    startContainer(false);
  }

  /**
   * Starts the PostgreSQL container, if needed, and restores dump.sql into a new database if it
   * has not been restored yet in this JVM, or if a fresh database is asked for.
   */
  public static synchronized void startContainer(boolean freshDatabase)
      throws IOException, InterruptedException {
    if (!container.isRunning()) {
      long start = System.currentTimeMillis();
      log.info("🟡 Starting PostgreSQL container...");
      container.start();
      log.info("🟢 Container started in {} ms", System.currentTimeMillis() - start);
    }
    if (!dumpRestored || freshDatabase) {
      restoreDump();
    }
  }

  /**
   * Drops the database and restores it from dump.sql, so that it is in its pristine, pre-Flyway
   * state. A reused container may still hold the data of an earlier run, so the database is
   * always recreated rather than imported over.
   */
  private static void restoreDump() throws IOException, InterruptedException {
    long start = System.currentTimeMillis();
    recreateDatabase();
    copyDumpFile();
    importDump();
    analyzeDatabase();
    dumpRestored = true;
    log.info("🟢 Database restored from dump in {} ms", System.currentTimeMillis() - start);
  }

  /**
   * Drops the database, ending any connections to it, and creates it again, empty.
   */
  private static void recreateDatabase() throws IOException, InterruptedException {
    log.info("Recreating database {}...", DB_NAME);
    execAsAdmin("DROP DATABASE IF EXISTS " + DB_NAME + " WITH (FORCE);");
    execAsAdmin("CREATE DATABASE " + DB_NAME + " OWNER " + DB_USER + ";");
    log.info("Database {} recreated.", DB_NAME);
  }

  /**
   * Collects planner statistics for the restored database. A restored database has none until
   * autovacuum gets to it, and without them the planner can choose very slow plans.
   */
  private static void analyzeDatabase() throws IOException, InterruptedException {
    ExecResult result = container.execInContainer(
        "psql", "-U", DB_USER, "-d", DB_NAME, "-v", "ON_ERROR_STOP=1", "-c", "ANALYZE;");
    if (result.getExitCode() != 0) {
      throw new IllegalStateException("Failed to analyze the test database: " + result.getStderr());
    }
  }

  /**
   * Runs a statement from the maintenance database "postgres". The container's user is its
   * superuser.
   */
  private static void execAsAdmin(String sql) throws IOException, InterruptedException {
    ExecResult result = container.execInContainer(
        "psql", "-U", DB_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql);
    if (result.getExitCode() != 0) {
      throw new IllegalStateException(
          "Failed to run '" + sql + "' in the test database: " + result.getStderr());
    }
  }

  /**
   * Copies the SQL dump into the container.
   */
  private static void copyDumpFile() {
    log.info("Transferring dump file to container...");
    String hostPath = getDumpPath();
    File file = new File(hostPath);
    if (!file.exists()) {
      log.error("❌ Dump file does not exist on host: {}", hostPath);
      throw new RuntimeException("Dump file missing at: " + hostPath);
    }
    log.info("✅ Found dump file: {} ({} bytes)", file.getAbsolutePath(), file.length());

    container.copyFileToContainer(MountableFile.forHostPath(hostPath), getContainerMountPath());
    log.info("✅ Dump file transfer complete to {}", getContainerMountPath());
  }


  /**
   * Executes the SQL dump inside the container to preload schema and data.
   */
  private static void importDump() throws IOException, InterruptedException {
    log.info("Running SQL dump inside the container...");

    final int maxAttempts = 5;
    final int delayMillis = 3000;
    boolean success = false;

    for (int attempt = 1; attempt <= maxAttempts && !success; attempt++) {
      log.info("Attempt {} of {} to run psql dump import...", attempt, maxAttempts);
      try {
        // Debug: list files at target location
        log.info("Checking for dump file inside container at {}", getContainerMountPath());
        container.execInContainer("ls", "-lah", getContainerMountPath());

        // Run import
        container.execInContainer(psqlImportCommand());
        success = true;
        log.info("✅ Dump import completed successfully.");
      } catch (Exception e) {
        log.warn("⚠️ Attempt {} failed to import dump: {}", attempt, e.getMessage());
        if (attempt < maxAttempts) {
          log.info("Retrying after {}ms...", delayMillis);
          Thread.sleep(delayMillis);
        } else {
          log.error("❌ Failed to import dump after {} attempts.", maxAttempts);
          if (e instanceof InterruptedException) throw (InterruptedException) e;
          throw new IOException("Failed to import dump after multiple attempts", e);
        }
      }
    }

    log.info("Database is running: {}", container.isRunning());
    log.info("JDBC URL: {}", container.getJdbcUrl());
  }


  /**
   * Provides Spring Boot with the correct datasource properties from the container.
   *
   * @param registry Spring's dynamic property registry
   */
  public static void injectContainerProperties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", container::getJdbcUrl);
    registry.add("spring.datasource.username", container::getUsername);
    registry.add("spring.datasource.password", container::getPassword);
  }

  // Utility methods

  private static String getImage() {
    return "pgvector/pgvector:0.8.0-pg17";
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

  private static String[] psqlImportCommand() {
    return new String[]{"psql", "-d", DB_NAME, "-U", DB_USER, "-f", getContainerMountPath()};
  }

}
