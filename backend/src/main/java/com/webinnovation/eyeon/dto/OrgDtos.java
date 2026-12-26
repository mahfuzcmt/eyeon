package com.webinnovation.eyeon.dto;

import com.webinnovation.eyeon.domain.Organization;
import com.webinnovation.eyeon.domain.User;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class OrgDtos {

    private OrgDtos() {}

    public record OrgView(
            UUID id,
            String name,
            String slug,
            String planTier,
            String status,
            String contactEmail,
            String contactPhone,
            String address,
            String locale,
            String timezone,
            /** Org-owned Google Maps browser key; null = platform default key. */
            String googleMapsApiKey,
            Instant createdAt,
            Instant updatedAt
    ) {
        public static OrgView of(Organization o) {
            return new OrgView(
                    o.id(), o.name(), o.slug(), o.planTier(), o.status(),
                    o.contactEmail(), o.contactPhone(), o.address(),
                    o.locale(), o.timezone(), o.googleMapsApiKey(),
                    o.createdAt(), o.updatedAt());
        }
    }

    public record OrgUpdate(
            String name,
            String contactEmail,
            String contactPhone,
            String address,
            String locale,
            String timezone,
            /** Absent/null = unchanged; blank = clear (fall back to platform key). */
            String googleMapsApiKey
    ) {}

    public record UserView(
            UUID id,
            UUID orgId,
            String email,
            String phone,
            String fullName,
            String role,
            boolean isActive,
            boolean seeAllDevices,
            int assignedDeviceCount,
            Instant lastLoginAt,
            Instant createdAt,
            /** Monthly charge in BDT per tracker (V41); set by a Super Admin, 500 by default. */
            int subscriptionChargeBdt
    ) {
        public static UserView of(User u, int assignedDeviceCount, int subscriptionChargeBdt) {
            return new UserView(
                    u.id(), u.orgId(), u.loginName(), u.phone(), u.fullName(),
                    u.role(), u.isActive(), u.seeAllDevices(), assignedDeviceCount,
                    u.lastLoginAt(), u.createdAt(), subscriptionChargeBdt);
        }
    }

    /** An email, a mobile number, or both: at least one, checked in the controller. */
    public record UserCreate(
            @Email @Size(max = 255) String email,
            String phone,
            @NotBlank String fullName,
            @NotBlank String role,
            @NotBlank @Size(min = 8) String password,
            /** Super Admin only; null = the default (500). */
            Integer subscriptionChargeBdt
    ) {
        public UserCreate(String email, String phone, String fullName, String role, String password) {
            this(email, phone, fullName, role, password, null);
        }
    }

    public record UserUpdate(
            String fullName,
            String phone,
            String role,
            Boolean isActive,
            String password,
            /** Super Admin only; null = keep. */
            Integer subscriptionChargeBdt
    ) {
        public UserUpdate(String fullName, String phone, String role, Boolean isActive, String password) {
            this(fullName, phone, role, isActive, password, null);
        }
    }
}
