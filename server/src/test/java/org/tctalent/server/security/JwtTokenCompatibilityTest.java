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

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;
import org.tctalent.server.model.db.Role;
import org.tctalent.server.model.db.User;

/**
 * Checks that tokens still work across jjwt upgrades.
 * <p>
 * The saved tokens below were made by jjwt 0.11.2 with the test key {@link #SECRET}.
 * Do not regenerate them. The current code must accept them, and must build identical
 * tokens from the same input, so the old release accepts new tokens too.
 */
class JwtTokenCompatibilityTest {

    /** Test-only key, the same as jwt.secret in application-test.yml. */
    static final String SECRET =
        "6ss8CX6p45KwLbet7/2xTMHU3zha11vmIgKlh7H6EKf8e9Hge0ic+LPN7s8NupAMVj2CpaiVdU34/f9DC01EcA==";

    /** Admin login token: HS512, subject admin-user, expires 2100-01-01. */
    static final String LEGACY_ADMIN_LOGIN =
        "eyJhbGciOiJIUzUxMiJ9.eyJzdWIiOiJhZG1pbi11c2VyIiwiaWF0IjoxNzk2Njg4MDAwLCJleHAiOjQxMDI0NDQ4MDB9."
            + "hWAopW209OmlZyV21UFptQcNp4IUfbfFr0F_-dCHNe4vRrvGrqfXVfsOtd4Us56J0XcjM5fIbBB1_kUnDZKKvQ";

    /** Candidate login token: HS512, subject candidate-user, no expiry. */
    static final String LEGACY_CANDIDATE_LOGIN =
        "eyJhbGciOiJIUzUxMiJ9.eyJzdWIiOiJjYW5kaWRhdGUtdXNlciIsImlhdCI6MTc5NjY4ODAwMH0."
            + "1bpxytNHM04U_bg0jgBr0F6C6GWy5fWrxYXHXNFnAY_GRvKX7BXbJSYXD7h-KQPTYA_UpXB7-8Dbnu4a39M-Rw";

    /** Admin login token: HS512, subject admin-user, expired 2020-01-01. */
    static final String LEGACY_EXPIRED_LOGIN =
        "eyJhbGciOiJIUzUxMiJ9.eyJzdWIiOiJhZG1pbi11c2VyIiwiaWF0IjoxNTc3ODM2ODAwLCJleHAiOjE1Nzc4MzY4MDB9."
            + "-wNRVa-7oIAS4nFUTlC_uHjKb8AoQP_TtN2sUivqdp_vXfkKvuvjZ8YUkoEZT0gRGGVG8wZUgS2xOlNYh4aHsA";

    /** Candidate token: HS256, subject 12345. */
    static final String LEGACY_CANDIDATE =
        "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NSIsImlhdCI6MTc5Njc0MzIwNSwiZXhwIjo0Mzg4NzQzMjA1fQ."
            + "F-oriDR691T6tyxRJIrWobmQY-TBCOOEjbYlve1gJks";

    /** CV token: HS256, subject 45678, restricted to occupations 2 and 3. */
    static final String LEGACY_CV_RESTRICTED =
        "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI0NTY3OCIsIlJlc3RyaWN0Q2FuZGlkYXRlT2NjdXBhdGlvbnMiOiJ0cnVlIiwi"
            + "Q2FuZGlkYXRlT2NjdXBhdGlvbnMiOlsyLDNdLCJpYXQiOjE3OTY3NDMyMDUsImV4cCI6NDM4ODc0MzIwNX0."
            + "sNPQTZ_uLbro9zaTC1oI5umzu5-2sZRDpUUQunMJ3TM";

    /** CV token: HS256, subject 56789, not restricted, empty occupation list. */
    static final String LEGACY_CV_UNRESTRICTED =
        "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI1Njc4OSIsIlJlc3RyaWN0Q2FuZGlkYXRlT2NjdXBhdGlvbnMiOiJmYWxzZSIs"
            + "IkNhbmRpZGF0ZU9jY3VwYXRpb25zIjpbXSwiaWF0IjoxNzk2NzQzMjA1LCJleHAiOjQzODg3NDMyMDV9."
            + "C5-PQyO8aLDRcKajnAuj6vsYPe_Kk05CeO9fkJgrDvw";

    private JwtTokenProvider jwtTokenProvider;
    private CandidateTokenProvider candidateTokenProvider;

    @BeforeEach
    void setUp() {
        jwtTokenProvider = new JwtTokenProvider();
        ReflectionTestUtils.setField(jwtTokenProvider, "jwtSecretBase64", SECRET);
        ReflectionTestUtils.setField(jwtTokenProvider, "jwtExpirationInMs", 86_400_000);
        jwtTokenProvider.afterPropertiesSet();

        candidateTokenProvider = new CandidateTokenProvider();
        candidateTokenProvider.setJwtSecretBase64(SECRET);
    }

    // --- Legacy tokens are accepted ---

    @Test
    void legacyAdminLoginToken_isAccepted() {
        assertTrue(jwtTokenProvider.validateToken(LEGACY_ADMIN_LOGIN));
        assertEquals("admin-user", jwtTokenProvider.getUsernameFromJwt(LEGACY_ADMIN_LOGIN));
    }

    @Test
    void legacyCandidateLoginTokenWithoutExpiry_isAccepted() {
        assertTrue(jwtTokenProvider.validateToken(LEGACY_CANDIDATE_LOGIN));
        assertEquals("candidate-user", jwtTokenProvider.getUsernameFromJwt(LEGACY_CANDIDATE_LOGIN));
    }

    @Test
    void legacyCandidateToken_isAccepted() {
        assertEquals("12345", candidateTokenProvider.getCandidateNumberFromToken(LEGACY_CANDIDATE));

        CvClaims claims = candidateTokenProvider.getCvClaimsFromToken(LEGACY_CANDIDATE);
        assertEquals("12345", claims.candidateNumber());
        assertFalse(claims.restrictCandidateOccupations());
        assertTrue(claims.candidateOccupationIds().isEmpty());
    }

    @Test
    void legacyRestrictedCvToken_isAccepted() {
        CvClaims claims = candidateTokenProvider.getCvClaimsFromToken(LEGACY_CV_RESTRICTED);
        assertEquals("45678", claims.candidateNumber());
        assertTrue(claims.restrictCandidateOccupations());
        assertEquals(List.of(2L, 3L), claims.candidateOccupationIds());
    }

    @Test
    void legacyUnrestrictedCvToken_isAccepted() {
        CvClaims claims = candidateTokenProvider.getCvClaimsFromToken(LEGACY_CV_UNRESTRICTED);
        assertEquals("56789", claims.candidateNumber());
        assertFalse(claims.restrictCandidateOccupations());
        assertTrue(claims.candidateOccupationIds().isEmpty());
    }

    // --- New tokens keep the legacy algorithms and claim format ---

    @Test
    void newLoginToken_isSignedWithHs512() {
        Authentication authentication = mock(Authentication.class);
        TcUserDetails userDetails = mock(TcUserDetails.class);
        User user = mock(User.class);
        when(authentication.getPrincipal()).thenReturn(userDetails);
        when(userDetails.getUsername()).thenReturn("admin-user");
        when(userDetails.getUser()).thenReturn(user);
        when(user.getRole()).thenReturn(Role.admin);

        String token = jwtTokenProvider.generateToken(authentication);

        assertEquals("{\"alg\":\"HS512\"}", decodePart(token, 0));
        assertTrue(jwtTokenProvider.validateToken(token));
    }

    @Test
    void newCandidateAndCvTokens_areSignedWithHs256() {
        String candidate = candidateTokenProvider.generateToken("12345", 30);
        String cv = candidateTokenProvider.generateCvToken(
            new CvClaims("45678", true, List.of(2L, 3L)), 30);

        assertEquals("{\"alg\":\"HS256\"}", decodePart(candidate, 0));
        assertEquals("{\"alg\":\"HS256\"}", decodePart(cv, 0));
    }

    @Test
    void newCvToken_keepsLegacyClaimFormat() {
        String cv = candidateTokenProvider.generateCvToken(
            new CvClaims("45678", true, List.of(2L, 3L)), 30);

        String payload = decodePart(cv, 1);
        assertTrue(payload.contains("\"sub\":\"45678\""), payload);
        assertTrue(payload.contains("\"RestrictCandidateOccupations\":\"true\""), payload);
        assertTrue(payload.contains("\"CandidateOccupations\":[2,3]"), payload);
    }

    // --- New tokens are identical to legacy ones ---

    /**
     * The providers take their dates from the clock, so their builder calls are repeated
     * here with the saved tokens' dates. Keep these helpers in step with
     * {@link JwtTokenProvider#generateToken} and {@link CandidateTokenProvider}.
     */
    @Test
    void newLibrary_makesTokensIdenticalToLegacyOnes() {
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(SECRET));
        assertAll(
            () -> assertEquals(LEGACY_ADMIN_LOGIN,
                loginToken(key, "admin-user", 1796688000L, 4102444800L)),
            () -> assertEquals(LEGACY_CANDIDATE_LOGIN,
                loginToken(key, "candidate-user", 1796688000L, null)),
            () -> assertEquals(LEGACY_EXPIRED_LOGIN,
                loginToken(key, "admin-user", 1577836800L, 1577836800L)),
            () -> assertEquals(LEGACY_CANDIDATE,
                candidateToken(key, "12345", 1796743205L, 4388743205L)),
            () -> assertEquals(LEGACY_CV_RESTRICTED,
                cvToken(key, new CvClaims("45678", true, List.of(2L, 3L)), 1796743205L, 4388743205L)),
            () -> assertEquals(LEGACY_CV_UNRESTRICTED,
                cvToken(key, new CvClaims("56789", false, List.of()), 1796743205L, 4388743205L)));
    }

    /** Same calls as {@link JwtTokenProvider#generateToken}, with fixed dates. */
    private static String loginToken(SecretKey key, String subject, long issuedAt, Long expiry) {
        return Jwts.builder()
            .subject(subject)
            .issuedAt(seconds(issuedAt))
            .expiration(expiry == null ? null : seconds(expiry))
            .signWith(key, Jwts.SIG.HS512)
            .compact();
    }

    /** Same calls as {@link CandidateTokenProvider#generateToken}, with fixed dates. */
    private static String candidateToken(SecretKey key, String candidateNumber, long issuedAt,
        long expiry) {
        return Jwts.builder()
            .subject(candidateNumber)
            .issuedAt(seconds(issuedAt))
            .expiration(seconds(expiry))
            .signWith(key, Jwts.SIG.HS256)
            .compact();
    }

    /** Same calls as {@link CandidateTokenProvider#generateCvToken}, with fixed dates. */
    private static String cvToken(SecretKey key, CvClaims claims, long issuedAt, long expiry) {
        return Jwts.builder()
            .subject(claims.candidateNumber())
            .claim("RestrictCandidateOccupations", String.valueOf(claims.restrictCandidateOccupations()))
            .claim("CandidateOccupations", claims.candidateOccupationIds())
            .issuedAt(seconds(issuedAt))
            .expiration(seconds(expiry))
            .signWith(key, Jwts.SIG.HS256)
            .compact();
    }

    private static Date seconds(long epochSeconds) {
        return new Date(epochSeconds * 1000);
    }

    // --- Invalid tokens are rejected ---

    @Test
    void expiredLoginToken_isRejected() {
        assertFalse(jwtTokenProvider.validateToken(LEGACY_EXPIRED_LOGIN));
        assertThrows(JwtException.class,
            () -> jwtTokenProvider.getUsernameFromJwt(LEGACY_EXPIRED_LOGIN));
    }

    @Test
    void tamperedPayload_isRejected() {
        String login = replacePayload(LEGACY_ADMIN_LOGIN,
            "{\"sub\":\"someone-else\",\"iat\":1796688000,\"exp\":4102444800}");
        assertFalse(jwtTokenProvider.validateToken(login));

        String cv = replacePayload(LEGACY_CV_RESTRICTED,
            "{\"sub\":\"45678\",\"RestrictCandidateOccupations\":\"false\",\"exp\":4388743205}");
        assertThrows(JwtException.class, () -> candidateTokenProvider.getCvClaimsFromToken(cv));
    }

    @Test
    void tamperedSignature_isRejected() {
        String[] parts = LEGACY_ADMIN_LOGIN.split("\\.");
        char last = parts[2].charAt(0);
        String badSignature = (last == 'A' ? 'B' : 'A') + parts[2].substring(1);
        String token = parts[0] + "." + parts[1] + "." + badSignature;

        assertFalse(jwtTokenProvider.validateToken(token));
    }

    @Test
    void tokenSignedWithAnotherKey_isRejected() throws Exception {
        byte[] otherKey = new byte[64];
        Arrays.fill(otherKey, (byte) 7);
        String payload = "{\"sub\":\"admin-user\",\"exp\":4102444800}";

        String login = sign("{\"alg\":\"HS512\"}", payload, "HmacSHA512", otherKey);
        assertFalse(jwtTokenProvider.validateToken(login));

        String candidate = sign("{\"alg\":\"HS256\"}", payload, "HmacSHA256", otherKey);
        assertThrows(JwtException.class,
            () -> candidateTokenProvider.getCandidateNumberFromToken(candidate));
    }

    @Test
    void unsignedToken_isRejected() {
        String token = encode("{\"alg\":\"none\"}") + "."
            + encode("{\"sub\":\"admin-user\",\"exp\":4102444800}") + ".";

        assertFalse(jwtTokenProvider.validateToken(token));
        assertThrows(JwtException.class,
            () -> candidateTokenProvider.getCandidateNumberFromToken(token));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {" ", "not-a-token", "a.b.c"})
    void malformedLoginToken_isRejected(String token) {
        assertFalse(jwtTokenProvider.validateToken(token));
    }

    // --- Helpers (JDK only) ---

    private static String encode(String json) {
        return Base64.getUrlEncoder().withoutPadding()
            .encodeToString(json.getBytes(StandardCharsets.UTF_8));
    }

    private static String decodePart(String token, int index) {
        return new String(Base64.getUrlDecoder().decode(token.split("\\.")[index]),
            StandardCharsets.UTF_8);
    }

    private static String replacePayload(String token, String payloadJson) {
        String[] parts = token.split("\\.");
        return parts[0] + "." + encode(payloadJson) + "." + parts[2];
    }

    private static String sign(String headerJson, String payloadJson, String algorithm,
        byte[] key) throws Exception {
        String signingInput = encode(headerJson) + "." + encode(payloadJson);
        Mac mac = Mac.getInstance(algorithm);
        mac.init(new SecretKeySpec(key, algorithm));
        byte[] signature = mac.doFinal(signingInput.getBytes(StandardCharsets.US_ASCII));
        return signingInput + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(signature);
    }
}
