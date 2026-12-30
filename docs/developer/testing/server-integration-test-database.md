# Server integration test database

**Ticket:** TC-1599 (follow-up from TC-1189 §5)
**Scope:** Server integration tests that extend `BaseDBIntegrationTest` or `BaseJpaIntegrationTest`
**Code:** `server/src/test/java/org/tctalent/server/integration/helper/`

## 1. How the test database works

Integration tests run against a PostgreSQL Testcontainer (`pgvector/pgvector:0.8.0-pg17`),
loaded from `server/src/test/resources/dump.sql`. CI downloads the dump from S3; locally you
need your own copy (see the [Testing wiki](https://github.com/Talent-Catalog/talentcatalog/wiki/Testing)).

In one Gradle test run (one test JVM):

1. The first integration test class starts the container, if it is not already running.
2. `PostgresTestContainer` drops the `tctalent` database, creates it again, imports
   `dump.sql` and runs `ANALYZE`. This happens **once per run**.
3. The first Spring context to start runs Flyway, which migrates the database from the
   dump's version to the current one.
4. Every later test class shares that database. Nothing is reset between classes.

The container is reused across runs (`testcontainers.reuse.enable=true`), but each run
starts from a newly created database. Data left by an earlier run does not leak into the
next one.

## 2. What changed in TC-1599

| | Before | After |
| --- | --- | --- |
| Dump import | Before every integration test class (34 per run) | Once per run, into a new database |
| Existing database | Imported over, so most statements failed silently and only sequences were reset | Dropped and created again |
| Sequences | Reset to the dump's values for every class | Only move forward during a run |
| Planner statistics | Left over from earlier imports | `ANALYZE` after the import. Without it, `SavedListMatchingIntegrationTest` took 32 s instead of 1.6 s |
| Pristine database for one class | Not available | `@FreshDatabase` |
| JPA auditing in `@DataJpaTest` | Borrowed from another cached Spring context, so it failed or was skipped depending on class order | Enabled in each `@DataJpaTest` context, with no current auditor |

Two tests depended on the old behaviour and were fixed:

- `ApiJsonCompatibilityIntegrationTest` labels generated ids in its recorded JSON. On a
  fresh database the candidate and the property definition both got id 2, so the recorded
  file had labelled the candidate `<property.id>`. The property id is now replaced only in
  its links, and the test fails clearly if two labelled ids are ever equal.
- `@DataJpaTest` slices do not load `JpaAuditingConfig`. `AuditingEntityListener` is a
  `@Configurable` object, configured by one AspectJ aspect per JVM, so it took its handler
  from whichever `@SpringBootTest` context had registered the aspect last. When that context
  was evicted from Spring's test context cache (32 contexts at most), saves failed with
  "has been closed already". `BaseJpaIntegrationTest` now imports `JpaAuditingConfig`, with
  a test auditor provider that returns no auditor.

`BatchMetadataCleaner` was added in TC-1189 to work around the sequence resets. Those resets
are gone, but the cleaner stays: the batch tests use it to remove the Spring Batch metadata
they commit.

## 3. Writing integration tests

Because the database is shared by all test classes in a run:

1. **Extend `BaseDBIntegrationTest` or `BaseJpaIntegrationTest`.** Do not call
   `PostgresTestContainer.startContainer()` yourself.
2. **Prefer rollback.** `@DataJpaTest` is transactional by default. Add `@Transactional` to
   `@SpringBootTest` classes where you can.
3. **Clean up what you commit.** Tests that commit, for example through `TransactionTemplate`,
   batch jobs, asynchronous work or MockMvc calls outside a test transaction, must delete their
   data in `@AfterEach`. For Spring Batch metadata use `BatchMetadataCleaner.deleteJobs(...)`.
4. **Do not depend on what other tests leave behind.**
   - Do not hard-code ids or expect a sequence to start at a given value. Use the id of what
     you saved.
   - Do not assert global counts such as "there are 3 candidates". Count only the rows your
     test created.
   - Make names, usernames and other unique keys unique, for example with a UUID or
     `System.nanoTime()` suffix.
5. **Use `@FreshDatabase` only when a class really needs a pristine database.** It drops and
   restores the database before the class and rebuilds its Spring context, so that Flyway
   migrates the restored database. It is slow.

## 4. Checking for order dependence

Run the suite in a random class order with a fixed seed. Change the seed to try another order,
and reuse a failing seed to reproduce the failure:

```shell
JAVA_TOOL_OPTIONS='-Djunit.jupiter.testclass.order.default=org.junit.jupiter.api.ClassOrderer$Random -Djunit.jupiter.execution.order.random.seed=22' ./gradlew :server:test --rerun
```

Use `--rerun`, which re-runs only the test task. `--rerun-tasks` also rebuilds the UI bundles.

To run the full suite locally, the Spring contexts need `GOOGLE_DRIVE_PRIVATEKEY` and
`SF_PRIVATE_KEY`. They do not need real keys: a locally generated RSA key in PKCS#8 PEM format
lets the contexts start.

```shell
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out /tmp/test-key.pem
```

## 5. Validation

The full server suite (371 classes, 3,648 tests):

- passed in CI;
- passed locally in the default class order and in random class orders with seeds 22, 33, 44
  and 55. Before the auditing fix, seeds 22, 33 and 44 failed in 2 to 4 repository classes.

The dump is now restored once per run instead of 34 times. The local dump is small (one
restore takes about 0.5 s), so the time saved is modest: the full suite took 154 s locally
before and 126 to 146 s after. In CI the saving is within the variation of the test step,
which also includes `clean`, compilation and the UI bundle builds.

