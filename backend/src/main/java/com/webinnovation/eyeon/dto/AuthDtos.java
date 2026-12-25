package com.webinnovation.eyeon.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public final class AuthDtos {

    private AuthDtos() {}

    /** {@code email} is the email or the mobile number on the account; the name is kept for apps already installed. */
    public record LoginRequest(
            @NotBlank @Size(max = 255) String email,
            @NotBlank @Size(min = 8) String password
    ) {}

    public record RefreshRequest(@NotBlank String refreshToken) {}

    public record ChangePasswordRequest(
            @NotBlank String currentPassword,
            @NotBlank @Size(min = 8, max = 128) String newPassword
    ) {}

    /** Email or mobile number, as for signing in. */
    public record ForgotPasswordRequest(@NotBlank @Size(max = 255) String email) {}

    public record ResetPasswordRequest(
            @NotBlank @Size(max = 255) String email,
            @NotBlank @Size(min = 6, max = 6) String code,
            @NotBlank @Size(min = 8, max = 128) String newPassword
    ) {}

    public record TokenPair(String accessToken, String refreshToken) {}

    public record UserSummary(UUID id, String email, String fullName, String role, UUID orgId) {}

    public record OrgSummary(UUID id, String name, String slug, String planTier, String locale, String timezone,
                             String googleMapsApiKey) {}

    public record LoginResponse(
            String accessToken,
            String refreshToken,
            UserSummary user,
            OrgSummary org
    ) {}
}
