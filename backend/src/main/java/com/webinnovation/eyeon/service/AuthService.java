package com.webinnovation.eyeon.service;

import com.webinnovation.eyeon.domain.Organization;
import com.webinnovation.eyeon.domain.User;
import com.webinnovation.eyeon.dto.AuthDtos.ChangePasswordRequest;
import com.webinnovation.eyeon.dto.AuthDtos.ForgotPasswordRequest;
import com.webinnovation.eyeon.dto.AuthDtos.LoginRequest;
import com.webinnovation.eyeon.dto.AuthDtos.ResetPasswordRequest;
import com.webinnovation.eyeon.dto.AuthDtos.LoginResponse;
import com.webinnovation.eyeon.dto.AuthDtos.OrgSummary;
import com.webinnovation.eyeon.dto.AuthDtos.RefreshRequest;
import com.webinnovation.eyeon.dto.AuthDtos.TokenPair;
import com.webinnovation.eyeon.dto.AuthDtos.UserSummary;
import com.webinnovation.eyeon.exception.DomainException;
import com.webinnovation.eyeon.repository.OrganizationRepository;
import com.webinnovation.eyeon.repository.PasswordResetRepository;
import com.webinnovation.eyeon.repository.PasswordResetRepository.ResetCodeRow;
import com.webinnovation.eyeon.repository.RefreshTokenRepository;
import com.webinnovation.eyeon.repository.RefreshTokenRepository.RefreshTokenRow;
import com.webinnovation.eyeon.repository.UserRepository;
import com.webinnovation.eyeon.security.JwtService;
import com.webinnovation.eyeon.util.PasswordResetSupport;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuthService {

    private final UserRepository userRepo;
    private final OrganizationRepository orgRepo;
    private final RefreshTokenRepository refreshRepo;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuditService audit;
    private final PasswordResetRepository resetRepo;
    private final SmsService smsService;
    private final AuthThrottle throttle;

    private static final SecureRandom RNG = new SecureRandom();
    private static final Duration RESET_CODE_TTL = Duration.ofMinutes(15);
    private static final int RESET_MAX_ATTEMPTS = 5;
    private static final int RESET_MAX_CODES_PER_WINDOW = 3;
    private static final Duration RESET_WINDOW = Duration.ofMinutes(15);

    /**
     * @param clientIp the caller's address for the attempt limit (null when unknown)
     */
    public LoginResponse login(LoginRequest req, String clientIp) {
        // The email, or the mobile number on the account.
        String identifier = req.email().trim();
        String attemptKey = LoginId.throttleKey(identifier);
        if (throttle.loginBlocked(attemptKey, clientIp)) {
            throw new DomainException("TOO_MANY_ATTEMPTS",
                    "Too many failed sign-in attempts. Try again in 15 minutes.");
        }
        User user = LoginId.isPhone(identifier)
                ? byPhoneAndPassword(identifier, req.password())
                : userRepo.findByEmail(identifier)
                        .filter(u -> passwordEncoder.matches(req.password(), u.passwordHash())).orElse(null);
        if (user == null) {
            throttle.loginFailed(attemptKey, clientIp);
            throw new DomainException("INVALID_CREDENTIALS", "Email / mobile number or password is incorrect");
        }
        throttle.loginSucceeded(attemptKey);
        // Only after a correct password: otherwise this told anyone which emails are suspended accounts.
        if (!user.isActive()) {
            throw new DomainException("ACCOUNT_INACTIVE", "Account is suspended");
        }
        if (user.orgId() == null) {
            throw new DomainException("NO_ORG", "User is not assigned to an organization");
        }

        Organization org = orgRepo.findById(user.orgId())
                .orElseThrow(() -> new DomainException("ORG_NOT_FOUND", "Organization missing for user"));

        userRepo.touchLastLogin(user.id());

        TokenPair tokens = issueTokens(user.id(), user.orgId(), user.role());

        // login happens before TenantContext is set on the request — pass actor explicitly
        audit.recordFor(user.orgId(), user.id(), "AUTH_LOGIN", "user", user.id().toString(),
                java.util.Map.of("email", user.loginName()));

        return new LoginResponse(
                tokens.accessToken(),
                tokens.refreshToken(),
                new UserSummary(user.id(), user.loginName(), user.fullName(), user.role(), user.orgId()),
                new OrgSummary(org.id(), org.name(), org.slug(), org.planTier(), org.locale(), org.timezone(),
                        org.googleMapsApiKey())
        );
    }

    /**
     * The one account with this mobile number whose password this is. A number can be on several
     * accounts (two parents sharing a phone), so the password decides; when it fits more than one,
     * nobody is signed in rather than the wrong person.
     */
    private User byPhoneAndPassword(String phone, String password) {
        String key = LoginId.phoneKey(phone);
        if (key == null) return null;
        List<User> matching = userRepo.findByPhoneKey(key).stream()
                .filter(u -> passwordEncoder.matches(password, u.passwordHash())).toList();
        if (matching.size() > 1) {
            log.warn("sign-in by mobile number: {} accounts share the number and the password; refused", matching.size());
            return null;
        }
        return matching.isEmpty() ? null : matching.get(0);
    }

    /**
     * The account a password reset is for: by email, or by mobile number when exactly one active
     * account has it (there is no password to tell two apart).
     */
    private java.util.Optional<User> forReset(String identifier) {
        String id = identifier.trim();
        if (!LoginId.isPhone(id)) return userRepo.findByEmail(id.toLowerCase());
        String key = LoginId.phoneKey(id);
        if (key == null) return java.util.Optional.empty();
        List<User> active = userRepo.findByPhoneKey(key).stream().filter(User::isActive).toList();
        if (active.size() > 1) log.info("password reset by mobile number: {} accounts share it; they must use their email", active.size());
        return active.size() == 1 ? java.util.Optional.of(active.get(0)) : java.util.Optional.empty();
    }

    public TokenPair refresh(RefreshRequest req) {
        String hash = sha256(req.refreshToken());
        RefreshTokenRow row = refreshRepo.findByHash(hash)
                .orElseThrow(() -> new DomainException("INVALID_REFRESH", "Refresh token not recognized"));

        boolean resumeChain = false;
        if (row.revokedAt() != null && !withinRotationGrace(row, Instant.now())) {
            // The phone never got (or never saved) the pair this token was exchanged for: that
            // replacement was never used. Continue from here instead of signing the user out.
            resumeChain = mayResume(row) && refreshRepo.isUnused(row.replacedBy());
            if (!resumeChain) {
                throw new DomainException("REFRESH_REVOKED", "Refresh token has been revoked");
            }
        }
        if (row.expiresAt().isBefore(Instant.now())) {
            throw new DomainException("REFRESH_EXPIRED", "Refresh token has expired");
        }

        User user = userRepo.findById(row.userId())
                .orElseThrow(() -> new DomainException("USER_NOT_FOUND", "User no longer exists"));
        if (!user.isActive()) {
            // A disabled account gets no new tokens. Answered like a revoked token (401), which
            // every client already handles by signing out.
            refreshRepo.revokeAllForUser(user.id());
            throw new DomainException("REFRESH_REVOKED", "Refresh token has been revoked");
        }

        if (resumeChain) {
            refreshRepo.revoke(row.replacedBy()); // retire the replacement nobody ever used
            log.info("Refresh: resumed session of user {} from an exchanged token whose replacement was never used",
                    user.id());
        }
        // Rotate: revoke old (usable for ROTATION_GRACE, and while its replacement is unused), issue new
        Issued issued = issue(user.id(), user.orgId(), user.role());
        refreshRepo.markRotated(row.id(), issued.refreshId());
        return issued.pair();
    }

    /** An exchanged (not password-revoked) token that knows its replacement (V34). */
    static boolean mayResume(RefreshTokenRow row) {
        return row.rotatedAt() != null && row.replacedBy() != null;
    }

    /**
     * How long a refresh token stays usable after it was exchanged. Covers a reply that never
     * reached the phone (weak mobile data, app killed before saving the new pair), which used
     * to sign the user out on the next refresh. A password change ends it at once (V31).
     */
    static final java.time.Duration ROTATION_GRACE = java.time.Duration.ofMinutes(2);

    static boolean withinRotationGrace(RefreshTokenRow row, Instant now) {
        return row.rotatedAt() != null && !row.rotatedAt().plus(ROTATION_GRACE).isBefore(now);
    }

    /**
     * Logged-in change. Verifies the current password, stores the new hash,
     * revokes every refresh token (other devices must sign in again) and hands
     * the caller a fresh pair so their own session continues.
     */
    public TokenPair changePassword(UUID userId, ChangePasswordRequest req) {
        User user = userRepo.findById(userId)
                .orElseThrow(() -> new DomainException("USER_NOT_FOUND", "User no longer exists"));
        if (!passwordEncoder.matches(req.currentPassword(), user.passwordHash())) {
            throw new DomainException("WRONG_PASSWORD", "Current password is incorrect");
        }
        validateNewPassword(req.newPassword(), req.currentPassword());
        userRepo.updatePasswordById(userId, passwordEncoder.encode(req.newPassword()));
        refreshRepo.revokeAllForUser(userId);
        audit.recordFor(user.orgId(), userId, "AUTH_PASSWORD_CHANGE", "user", userId.toString(), Map.of());
        return issueTokens(userId, user.orgId(), user.role());
    }

    /**
     * Step 1 of forgot-password. Always silent about whether the email exists.
     * Sends a 6-digit code to the user's phone by SMS (logged when no SMS
     * provider is configured). Users without a phone get nothing and must ask
     * their org admin, which is what the UI copy says.
     */
    public void forgotPassword(ForgotPasswordRequest req) {
        var userOpt = forReset(req.email());
        if (userOpt.isEmpty()) {
            log.info("forgot-password for an unknown email or mobile number (ignored)");
            return;
        }
        User user = userOpt.get();
        if (!user.isActive()) return;
        if (user.phone() == null || user.phone().isBlank()) {
            log.info("forgot-password: user {} has no phone; no code sent", user.id());
            return;
        }
        if (resetRepo.countCreatedSince(user.id(), Instant.now().minus(RESET_WINDOW)) >= RESET_MAX_CODES_PER_WINDOW) {
            log.warn("forgot-password rate limit hit for user {}", user.id());
            return;
        }
        if (throttle.resetLocked(user.id())) {
            log.warn("forgot-password: user {} is locked after too many wrong codes; no code sent", user.id());
            return;
        }
        if (!throttle.allowResetSms(user.phone())) {
            log.warn("forgot-password: daily SMS cap reached for the phone of user {}; no code sent", user.id());
            return;
        }
        String code = PasswordResetSupport.generateCode();
        resetRepo.consumeAllForUser(user.id());
        resetRepo.create(user.id(), sha256(code), smsService.isConfigured() ? "SMS" : "LOG",
                Instant.now().plus(RESET_CODE_TTL));
        smsService.sendRaw(user.phone(),
                "EyeOn: your password reset code is " + code + ". It expires in 15 minutes. "
                        + "If you did not request this, ignore this message.");
        audit.recordFor(user.orgId(), user.id(), "AUTH_PASSWORD_RESET_REQUESTED", "user", user.id().toString(),
                Map.of("phone", PasswordResetSupport.maskPhone(user.phone())));
    }

    /** Step 2: code + new password. Generic error for every failure mode so codes can't be probed. */
    public void resetPassword(ResetPasswordRequest req) {
        DomainException invalid = new DomainException("INVALID_RESET_CODE",
                "The code is invalid or has expired. Request a new one.");
        User user = forReset(req.email()).orElseThrow(() -> invalid);
        if (throttle.resetLocked(user.id())) {
            throw invalid;
        }
        ResetCodeRow row = resetRepo.findLatestUnused(user.id()).orElseThrow(() -> invalid);
        if (row.expiresAt().isBefore(Instant.now()) || row.attempts() >= RESET_MAX_ATTEMPTS) {
            throw invalid;
        }
        if (!MessageDigest.isEqual(row.codeHash().getBytes(java.nio.charset.StandardCharsets.UTF_8),
                sha256(req.code().trim()).getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
            resetRepo.bumpAttempts(row.id());
            if (row.attempts() + 1 >= RESET_MAX_ATTEMPTS) {
                // This code is used up. Without the lock the next code gave five more guesses at once.
                throttle.lockReset(user.id());
                log.warn("reset-password: user {} locked for {} min after {} wrong codes",
                        user.id(), AuthThrottle.RESET_LOCK.toMinutes(), RESET_MAX_ATTEMPTS);
            }
            throw invalid;
        }
        validateNewPassword(req.newPassword(), null);
        userRepo.updatePasswordById(user.id(), passwordEncoder.encode(req.newPassword()));
        resetRepo.consumeAllForUser(user.id());
        refreshRepo.revokeAllForUser(user.id());
        audit.recordFor(user.orgId(), user.id(), "AUTH_PASSWORD_RESET", "user", user.id().toString(), Map.of());
    }

    /** CLAUDE.md §14.2: length is the meaningful factor; no complexity rules. */
    private static void validateNewPassword(String newPassword, String currentPassword) {
        if (newPassword == null || newPassword.length() < 8) {
            throw new DomainException("WEAK_PASSWORD", "Password must be at least 8 characters");
        }
        if (currentPassword != null && currentPassword.equals(newPassword)) {
            throw new DomainException("SAME_PASSWORD", "New password must differ from the current one");
        }
    }

    private TokenPair issueTokens(UUID userId, UUID orgId, String role) {
        return issue(userId, orgId, role).pair();
    }

    private record Issued(TokenPair pair, UUID refreshId) {}

    private Issued issue(UUID userId, UUID orgId, String role) {
        String access = jwtService.issueAccessToken(userId, orgId, role);
        String refresh = randomRefreshToken();
        Instant expiresAt = Instant.now().plus(jwtService.refreshTtl());
        UUID id = refreshRepo.create(userId, sha256(refresh), expiresAt);
        return new Issued(new TokenPair(access, refresh), id);
    }

    private static String randomRefreshToken() {
        byte[] bytes = new byte[48];
        RNG.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
