/*
 * Copyright (c) 2026 Talent Catalog.
 *
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or any later version.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT
 * ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
 * FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License
 * for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see https://www.gnu.org/licenses/.
 */

package org.tctalent.server.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.File;
import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.net.MalformedURLException;
import java.net.URL;
import java.net.URLClassLoader;
import java.security.Key;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.Enumeration;
import java.util.List;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;
import org.tctalent.server.model.db.Role;
import org.tctalent.server.model.db.User;

/**
 * Checks that the previous jjwt release (0.11.2) accepts tokens made by the current code.
 * During a deploy, servers on the old and the new release can run side by side, so a token
 * issued by a new server must still work on an old one.
 * <p>
 * The 0.11.2 jars come from the {@code jjwtLegacy} Gradle configuration, which passes their path
 * in the {@code jjwt.legacy.classpath} system property. They are loaded in an isolated class
 * loader that takes {@code io.jsonwebtoken} classes only from those jars, so the current jjwt on
 * the test classpath is never used for verification. Other classes, such as Jackson 2, come
 * from the test classpath.
 * <p>
 * The old library is called by reflection with the same calls the code made before the upgrade:
 * {@code Jwts.parserBuilder().setSigningKey(key).build().parseClaimsJws(token).getBody()}, and
 * {@code claims.get("CandidateOccupations", ArrayList.class)} for CV tokens.
 * <p>
 * Run with Gradle. Run elsewhere, for example straight from an IDE, the system property is
 * missing and the tests are skipped.
 * <p>
 * This test matters while the release before the jjwt 0.13 upgrade can still be running. Once
 * that release is gone everywhere, it can be removed with the {@code jjwtLegacy} configuration.
 *
 * @see JwtTokenCompatibilityTest for old tokens accepted by the new code
 */
class JwtLegacyLibraryCompatibilityTest {

    private static final String LEGACY_CLASSPATH_PROPERTY = "jjwt.legacy.classpath";
    private static final String LEGACY_VERSION = "0.11.2";

    private static LegacyJjwtClassLoader legacyLoader;

    private JwtTokenProvider jwtTokenProvider;
    private CandidateTokenProvider candidateTokenProvider;

    @BeforeAll
    static void loadLegacyJjwt() throws MalformedURLException {
        String classpath = System.getProperty(LEGACY_CLASSPATH_PROPERTY);
        assumeTrue(classpath != null && !classpath.isBlank(),
            "Set by Gradle. Run this test with Gradle: " + LEGACY_CLASSPATH_PROPERTY + " is not set");

        List<URL> urls = new ArrayList<>();
        for (String path : classpath.split(File.pathSeparator)) {
            urls.add(new File(path).toURI().toURL());
        }
        legacyLoader = new LegacyJjwtClassLoader(urls.toArray(new URL[0]),
            JwtLegacyLibraryCompatibilityTest.class.getClassLoader());
    }

    @AfterAll
    static void closeLegacyJjwt() throws IOException {
        if (legacyLoader != null) {
            legacyLoader.close();
        }
    }

    @BeforeEach
    void setUp() {
        jwtTokenProvider = new JwtTokenProvider();
        ReflectionTestUtils.setField(jwtTokenProvider, "jwtSecretBase64",
            JwtTokenCompatibilityTest.SECRET);
        ReflectionTestUtils.setField(jwtTokenProvider, "jwtExpirationInMs", 86_400_000);
        jwtTokenProvider.afterPropertiesSet();

        candidateTokenProvider = new CandidateTokenProvider();
        candidateTokenProvider.setJwtSecretBase64(JwtTokenCompatibilityTest.SECRET);
    }

    @Test
    void legacyLibraryIsTheOldReleaseInIsolation() throws Exception {
        Class<?> jwts = legacyLoader.loadClass("io.jsonwebtoken.Jwts");

        assertSame(legacyLoader, jwts.getClassLoader(), "Jwts must come from the old jars");
        String location = jwts.getProtectionDomain().getCodeSource().getLocation().toString();
        assertTrue(location.contains("jjwt-api-" + LEGACY_VERSION), location);
    }

    @Test
    void newAdminLoginToken_isAcceptedByLegacyLibrary() throws Exception {
        String token = jwtTokenProvider.generateToken(authenticationFor("admin-user", Role.admin));

        LegacyClaims claims = parseWithLegacyLibrary(token, secretKeyBytes());

        assertEquals("admin-user", claims.subject());
        assertNotNull(claims.expiration(), "Admin login tokens expire");
    }

    @Test
    void newCandidateLoginTokenWithoutExpiry_isAcceptedByLegacyLibrary() throws Exception {
        String token = jwtTokenProvider.generateToken(authenticationFor("candidate-user", Role.user));

        LegacyClaims claims = parseWithLegacyLibrary(token, secretKeyBytes());

        assertEquals("candidate-user", claims.subject());
        assertNull(claims.expiration(), "Candidate login tokens do not expire");
    }

    @Test
    void newCandidateToken_isAcceptedByLegacyLibrary() throws Exception {
        String token = candidateTokenProvider.generateToken("12345", 30);

        LegacyClaims claims = parseWithLegacyLibrary(token, secretKeyBytes());

        assertEquals("12345", claims.subject());
        assertNull(claims.restrictCandidateOccupations());
        assertNull(claims.candidateOccupations());
    }

    @Test
    void newRestrictedCvToken_isReadByLegacyLibraryAsBefore() throws Exception {
        String token = candidateTokenProvider.generateCvToken(
            new CvClaims("45678", true, List.of(2L, 3L)), 30);

        LegacyClaims claims = parseWithLegacyLibrary(token, secretKeyBytes());

        assertEquals("45678", claims.subject());
        assertEquals("true", claims.restrictCandidateOccupations());
        assertEquals(List.of(2L, 3L), toLongs(claims.candidateOccupations()));
    }

    @Test
    void newUnrestrictedCvToken_isReadByLegacyLibraryAsBefore() throws Exception {
        String token = candidateTokenProvider.generateCvToken(
            new CvClaims("56789", false, List.of()), 30);

        LegacyClaims claims = parseWithLegacyLibrary(token, secretKeyBytes());

        assertEquals("56789", claims.subject());
        assertEquals("false", claims.restrictCandidateOccupations());
        assertTrue(claims.candidateOccupations().isEmpty());
    }

    @Test
    void newTokenWithDifferentKey_isRejectedByLegacyLibrary() {
        byte[] otherKey = new byte[64];
        java.util.Arrays.fill(otherKey, (byte) 7);
        String token = candidateTokenProvider.generateToken("12345", 30);

        Exception ex = assertThrows(Exception.class, () -> parseWithLegacyLibrary(token, otherKey));

        assertEquals("io.jsonwebtoken.security.SignatureException", ex.getClass().getName());
        assertSame(legacyLoader, ex.getClass().getClassLoader(),
            "The old library, not the current one, must have rejected the token");
    }

    // --- Helpers ---

    /** The claims the code read before the upgrade, read with jjwt 0.11.2. */
    private record LegacyClaims(String subject, Date expiration,
        String restrictCandidateOccupations, ArrayList<?> candidateOccupations) {
    }

    /**
     * Parses a token with jjwt 0.11.2, as the code did before the upgrade.
     * Throws the old library's own exception if it rejects the token.
     */
    private static LegacyClaims parseWithLegacyLibrary(String token, byte[] keyBytes)
        throws Exception {
        return withLegacyContextClassLoader(() -> {
            Class<?> jwts = legacyLoader.loadClass("io.jsonwebtoken.Jwts");
            Class<?> keys = legacyLoader.loadClass("io.jsonwebtoken.security.Keys");
            Class<?> parserBuilderType = legacyLoader.loadClass("io.jsonwebtoken.JwtParserBuilder");
            Class<?> parserType = legacyLoader.loadClass("io.jsonwebtoken.JwtParser");
            Class<?> jwtType = legacyLoader.loadClass("io.jsonwebtoken.Jwt");
            Class<?> claimsType = legacyLoader.loadClass("io.jsonwebtoken.Claims");

            Object key = keys.getMethod("hmacShaKeyFor", byte[].class).invoke(null, keyBytes);
            Object builder = jwts.getMethod("parserBuilder").invoke(null);
            builder = parserBuilderType.getMethod("setSigningKey", Key.class).invoke(builder, key);
            Object parser = parserBuilderType.getMethod("build").invoke(builder);
            Object jws = parserType.getMethod("parseClaimsJws", String.class).invoke(parser, token);
            Object claims = jwtType.getMethod("getBody").invoke(jws);

            var get = claimsType.getMethod("get", String.class, Class.class);
            return new LegacyClaims(
                (String) claimsType.getMethod("getSubject").invoke(claims),
                (Date) claimsType.getMethod("getExpiration").invoke(claims),
                (String) get.invoke(claims, "RestrictCandidateOccupations", String.class),
                (ArrayList<?>) get.invoke(claims, "CandidateOccupations", ArrayList.class));
        });
    }

    /**
     * jjwt 0.11.2 finds its implementation and JSON classes through the thread's context
     * class loader, so it must be the isolated loader while the old library runs.
     */
    private static <T> T withLegacyContextClassLoader(Callable<T> action) throws Exception {
        Thread thread = Thread.currentThread();
        ClassLoader previous = thread.getContextClassLoader();
        thread.setContextClassLoader(legacyLoader);
        try {
            return action.call();
        } catch (InvocationTargetException ex) {
            if (ex.getCause() instanceof Exception cause) {
                throw cause;
            }
            throw ex;
        } finally {
            thread.setContextClassLoader(previous);
        }
    }

    private static List<Long> toLongs(ArrayList<?> ids) {
        List<Long> longs = new ArrayList<>();
        for (Object id : ids) {
            longs.add(assertInstanceOf(Number.class, id).longValue());
        }
        return longs;
    }

    private static byte[] secretKeyBytes() {
        return Base64.getDecoder().decode(JwtTokenCompatibilityTest.SECRET);
    }

    private static Authentication authenticationFor(String username, Role role) {
        Authentication authentication = mock(Authentication.class);
        TcUserDetails userDetails = mock(TcUserDetails.class);
        User user = mock(User.class);
        when(authentication.getPrincipal()).thenReturn(userDetails);
        when(userDetails.getUsername()).thenReturn(username);
        when(userDetails.getUser()).thenReturn(user);
        when(user.getRole()).thenReturn(role);
        return authentication;
    }

    /**
     * Loads {@code io.jsonwebtoken} classes, and their service files, only from the old jars.
     * Everything else is loaded by the parent, the test class loader, as usual.
     */
    private static final class LegacyJjwtClassLoader extends URLClassLoader {

        private static final String JJWT_PACKAGE = "io.jsonwebtoken.";
        private static final String JJWT_SERVICES = "META-INF/services/io.jsonwebtoken.";

        LegacyJjwtClassLoader(URL[] urls, ClassLoader parent) {
            super(urls, parent);
        }

        @Override
        protected Class<?> loadClass(String name, boolean resolve) throws ClassNotFoundException {
            if (!name.startsWith(JJWT_PACKAGE)) {
                return super.loadClass(name, resolve);
            }
            synchronized (getClassLoadingLock(name)) {
                Class<?> loaded = findLoadedClass(name);
                if (loaded == null) {
                    loaded = findClass(name);
                }
                if (resolve) {
                    resolveClass(loaded);
                }
                return loaded;
            }
        }

        @Override
        public URL getResource(String name) {
            return name.startsWith(JJWT_SERVICES) ? findResource(name) : super.getResource(name);
        }

        @Override
        public Enumeration<URL> getResources(String name) throws IOException {
            return name.startsWith(JJWT_SERVICES)
                ? findResources(name)
                : super.getResources(name);
        }
    }
}
