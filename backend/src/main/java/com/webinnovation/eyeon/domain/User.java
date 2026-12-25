package com.webinnovation.eyeon.domain;

import java.time.Instant;
import java.util.UUID;

public record User(
        UUID id,
        UUID orgId,
        String email,
        String phone,
        String passwordHash,
        String fullName,
        String role,
        boolean isActive,
        boolean seeAllDevices,
        Instant lastLoginAt,
        Instant createdAt,
        Instant updatedAt
) {
    /**
     * What this user signs in with, never null: the email, or the mobile number of an account that
     * has no email (V40). Every API answer puts this in its {@code email} field, because web pages
     * and installed apps were written when an email always existed and break on a missing one.
     */
    public String loginName() {
        return email != null ? email : phone;
    }
}
