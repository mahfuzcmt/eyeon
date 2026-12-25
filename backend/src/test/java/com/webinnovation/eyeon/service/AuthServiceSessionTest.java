package com.webinnovation.eyeon.service;

import com.webinnovation.eyeon.domain.User;
import com.webinnovation.eyeon.dto.AuthDtos.ForgotPasswordRequest;
import com.webinnovation.eyeon.dto.AuthDtos.LoginRequest;
import com.webinnovation.eyeon.dto.AuthDtos.RefreshRequest;
import com.webinnovation.eyeon.dto.AuthDtos.ResetPasswordRequest;
import com.webinnovation.eyeon.exception.DomainException;
import com.webinnovation.eyeon.repository.OrganizationRepository;
import com.webinnovation.eyeon.repository.PasswordResetRepository;
import com.webinnovation.eyeon.repository.PasswordResetRepository.ResetCodeRow;
import com.webinnovation.eyeon.repository.RefreshTokenRepository;
import com.webinnovation.eyeon.repository.RefreshTokenRepository.RefreshTokenRow;
import com.webinnovation.eyeon.repository.UserRepository;
import com.webinnovation.eyeon.security.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Sign-in, refresh and reset for accounts that are disabled or being guessed at. */
class AuthServiceSessionTest {

    private static final String EMAIL = "parent@x.test";
    private static final String IP = "203.0.113.7";

    private final UUID orgId = UUID.randomUUID();
    private final UUID userId = UUID.randomUUID();
    private final UserRepository users = mock(UserRepository.class);
    private final RefreshTokenRepository refresh = mock(RefreshTokenRepository.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final JwtService jwt = mock(JwtService.class);
    private final PasswordResetRepository resets = mock(PasswordResetRepository.class);
    private final SmsService sms = mock(SmsService.class);
    private final AuthThrottle throttle = mock(AuthThrottle.class);
    private final AuthService service = new AuthService(users, mock(OrganizationRepository.class), refresh, encoder,
            jwt, mock(AuditService.class), resets, sms, throttle);

    private User user(boolean active) {
        User u = new User(userId, orgId, EMAIL, "+8801712345678", "hash", "Parent", "ORG_USER", active, false, null,
                Instant.now(), Instant.now());
        when(users.findByEmail(EMAIL)).thenReturn(Optional.of(u));
        when(users.findById(userId)).thenReturn(Optional.of(u));
        return u;
    }

    private String code(Runnable call) {
        return assertThrows(DomainException.class, call::run).getCode();
    }

    @Test
    void a_disabled_user_cannot_refresh_and_loses_every_session() {
        user(false);
        when(refresh.findByHash(anyString())).thenReturn(Optional.of(new RefreshTokenRow(UUID.randomUUID(), userId,
                Instant.now().plusSeconds(3600), null, null, null)));

        assertEquals("REFRESH_REVOKED", code(() -> service.refresh(new RefreshRequest("token"))));
        verify(refresh).revokeAllForUser(userId);
        verify(refresh, never()).create(any(), any(), any());
    }

    @Test
    void an_active_user_still_refreshes() {
        user(true);
        when(jwt.refreshTtl()).thenReturn(Duration.ofDays(30));
        when(jwt.issueAccessToken(userId, orgId, "ORG_USER")).thenReturn("access");
        when(refresh.findByHash(anyString())).thenReturn(Optional.of(new RefreshTokenRow(UUID.randomUUID(), userId,
                Instant.now().plusSeconds(3600), null, null, null)));

        assertEquals("access", service.refresh(new RefreshRequest("token")).accessToken());
        verify(refresh, never()).revokeAllForUser(any());
    }

    @Test
    void a_suspended_account_is_only_revealed_to_someone_who_knows_the_password() {
        user(false);
        when(encoder.matches("wrong-password", "hash")).thenReturn(false);
        when(encoder.matches("right-password", "hash")).thenReturn(true);

        assertEquals("INVALID_CREDENTIALS", code(() -> service.login(new LoginRequest(EMAIL, "wrong-password"), IP)));
        assertEquals("ACCOUNT_INACTIVE", code(() -> service.login(new LoginRequest(EMAIL, "right-password"), IP)));
    }

    @Test
    void failed_sign_ins_are_counted_and_a_blocked_caller_is_refused_before_the_password_is_checked() {
        user(true);
        when(encoder.matches(anyString(), anyString())).thenReturn(false);

        assertEquals("INVALID_CREDENTIALS", code(() -> service.login(new LoginRequest(EMAIL, "wrong-password"), IP)));
        verify(throttle).loginFailed(EMAIL, IP);

        when(throttle.loginBlocked(EMAIL, IP)).thenReturn(true);
        assertEquals("TOO_MANY_ATTEMPTS", code(() -> service.login(new LoginRequest(EMAIL, "right-password"), IP)));
        verify(encoder, never()).matches("right-password", "hash");
    }

    @Test
    void an_unknown_email_counts_as_a_failed_sign_in_too() {
        when(users.findByEmail("nobody@x.test")).thenReturn(Optional.empty());

        assertEquals("INVALID_CREDENTIALS",
                code(() -> service.login(new LoginRequest("nobody@x.test", "some-password"), IP)));
        verify(throttle).loginFailed("nobody@x.test", IP);
    }

    @Test
    void the_fifth_wrong_reset_code_locks_further_reset_attempts() {
        user(true);
        when(resets.findLatestUnused(userId)).thenReturn(Optional.of(new ResetCodeRow(UUID.randomUUID(), userId,
                "some-other-hash", Instant.now().plusSeconds(600), null, 4)));

        assertEquals("INVALID_RESET_CODE",
                code(() -> service.resetPassword(new ResetPasswordRequest(EMAIL, "000000", "new-password"))));
        verify(throttle).lockReset(userId);

        when(throttle.resetLocked(userId)).thenReturn(true);
        assertEquals("INVALID_RESET_CODE",
                code(() -> service.resetPassword(new ResetPasswordRequest(EMAIL, "000000", "new-password"))));
        service.forgotPassword(new ForgotPasswordRequest(EMAIL));
        verify(resets, never()).create(any(), any(), any(), any());
        verify(sms, never()).sendRaw(anyString(), anyString());
    }

    @Test
    void no_reset_sms_once_the_phone_has_had_its_daily_allowance() {
        user(true);
        when(throttle.allowResetSms("+8801712345678")).thenReturn(false);

        service.forgotPassword(new ForgotPasswordRequest(EMAIL));
        verify(sms, never()).sendRaw(anyString(), anyString());

        when(throttle.allowResetSms("+8801712345678")).thenReturn(true);
        service.forgotPassword(new ForgotPasswordRequest(EMAIL));
        verify(sms).sendRaw(anyString(), anyString());
    }

    private User withPhone(UUID id, String phone, String hash) {
        return new User(id, orgId, id + "@x.test", phone, hash, "Parent", "ORG_USER", true, false, null,
                Instant.now(), Instant.now());
    }

    @Test
    void a_mobile_number_signs_in_the_account_whose_password_it_is() {
        UUID other = UUID.randomUUID();
        when(users.findByPhoneKey("1712345678")).thenReturn(java.util.List.of(
                withPhone(other, "01712345678", "hash-other"), withPhone(userId, "+8801712345678", "hash")));
        when(encoder.matches("right-password", "hash")).thenReturn(true);

        // Past the password check: the next thing looked up is this user's organization.
        assertEquals("ORG_NOT_FOUND", code(() -> service.login(new LoginRequest("01712-345678", "right-password"), IP)));
        verify(throttle).loginSucceeded("tel:1712345678");
        assertEquals("INVALID_CREDENTIALS", code(() -> service.login(new LoginRequest("01712345678", "wrong-password"), IP)));
        verify(throttle).loginFailed("tel:1712345678", IP);
    }

    @Test
    void a_number_and_password_that_fit_two_accounts_sign_in_nobody() {
        when(users.findByPhoneKey("1712345678")).thenReturn(java.util.List.of(
                withPhone(UUID.randomUUID(), "01712345678", "hash"), withPhone(userId, "01712345678", "hash")));
        when(encoder.matches("same-password", "hash")).thenReturn(true);

        assertEquals("INVALID_CREDENTIALS", code(() -> service.login(new LoginRequest("01712345678", "same-password"), IP)));
    }

    @Test
    void something_that_is_not_a_number_or_an_email_is_refused_without_a_lookup() {
        assertEquals("INVALID_CREDENTIALS", code(() -> service.login(new LoginRequest("rafi", "some-password"), IP)));
        verify(users, never()).findByPhoneKey(anyString());
    }

    @Test
    void a_reset_code_is_sent_for_a_mobile_number_only_when_one_account_has_it() {
        when(throttle.allowResetSms(anyString())).thenReturn(true);
        when(users.findByPhoneKey("1712345678")).thenReturn(java.util.List.of(
                withPhone(UUID.randomUUID(), "01712345678", "h1"), withPhone(userId, "01712345678", "h2")));
        service.forgotPassword(new ForgotPasswordRequest("01712345678"));
        verify(sms, never()).sendRaw(anyString(), anyString());

        when(users.findByPhoneKey("1812345678")).thenReturn(java.util.List.of(withPhone(userId, "01812345678", "h2")));
        service.forgotPassword(new ForgotPasswordRequest("+880 1812-345678"));
        verify(sms).sendRaw(org.mockito.ArgumentMatchers.eq("01812345678"), anyString());
    }
}
