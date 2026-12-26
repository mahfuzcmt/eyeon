package com.webinnovation.eyeon.api;

import com.webinnovation.eyeon.domain.Device;
import com.webinnovation.eyeon.domain.Organization;
import com.webinnovation.eyeon.domain.User;
import com.webinnovation.eyeon.dto.OrgDtos.OrgUpdate;
import com.webinnovation.eyeon.dto.OrgDtos.OrgView;
import com.webinnovation.eyeon.dto.OrgDtos.UserCreate;
import com.webinnovation.eyeon.dto.OrgDtos.UserUpdate;
import com.webinnovation.eyeon.dto.OrgDtos.UserView;
import com.webinnovation.eyeon.dto.UserDeviceDtos.AssignDevicesRequest;
import com.webinnovation.eyeon.dto.UserDeviceDtos.SetUserDevicesRequest;
import com.webinnovation.eyeon.dto.UserDeviceDtos.UpdateSeeAllDevicesRequest;
import com.webinnovation.eyeon.exception.DomainException;
import com.webinnovation.eyeon.exception.ForbiddenException;
import com.webinnovation.eyeon.exception.NotFoundException;
import com.webinnovation.eyeon.repository.DeviceRepository;
import com.webinnovation.eyeon.repository.OrganizationRepository;
import com.webinnovation.eyeon.repository.RefreshTokenRepository;
import com.webinnovation.eyeon.repository.UserDeviceRepository;
import com.webinnovation.eyeon.repository.UserRepository;
import com.webinnovation.eyeon.security.TenantContext;
import com.webinnovation.eyeon.service.AuditService;
import com.webinnovation.eyeon.util.GoogleMapsKey;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.webinnovation.eyeon.service.LoginId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/orgs")
@RequiredArgsConstructor
public class OrgController {

    private static final String ROLE_SUPER = "SUPER_ADMIN";

    private final OrganizationRepository orgRepo;
    private final com.webinnovation.eyeon.ws.LiveAudience liveAudience;
    private final UserRepository userRepo;
    private final UserDeviceRepository userDeviceRepo;
    private final DeviceRepository deviceRepo;
    private final PasswordEncoder passwordEncoder;
    private final AuditService audit;
    private final RefreshTokenRepository refreshRepo;

    @GetMapping("/me")
    public OrgView getMyOrg() {
        UUID orgId = TenantContext.requireOrgId();
        Organization org = orgRepo.findById(orgId)
                .orElseThrow(() -> new NotFoundException("organization", orgId.toString()));
        return OrgView.of(org);
    }

    @PatchMapping("/me")
    public OrgView updateMyOrg(@RequestBody OrgUpdate body) {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();
        int rows = orgRepo.update(orgId, body.name(), body.contactEmail(), body.contactPhone(),
                body.address(), body.locale(), body.timezone());
        if (rows == 0) {
            throw new NotFoundException("organization", orgId.toString());
        }
        // Map key: null = untouched, blank = clear, otherwise must look like a browser key.
        if (body.googleMapsApiKey() != null) {
            String key = GoogleMapsKey.normalize(body.googleMapsApiKey());
            if (key != null && !GoogleMapsKey.isValid(key)) {
                throw new DomainException("INVALID_MAPS_KEY",
                        "That does not look like a Google Maps browser API key (AIza… , 39 characters)");
            }
            orgRepo.updateGoogleMapsApiKey(orgId, key);
        }
        Organization updated = orgRepo.findById(orgId).orElseThrow();
        // Never log the key itself; the field list says it changed, the value stays in the DB.
        audit.record("ORG_UPDATE", "organization", orgId.toString(),
                Map.of("fields", nonNullFields(body)));
        return OrgView.of(updated);
    }

    @GetMapping("/me/users")
    public List<UserView> listUsers() {
        // Names, emails and phone numbers of every member: admin screens only.
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();
        Map<UUID, Integer> charges = userRepo.chargesByOrg(orgId);
        return userRepo.listByOrg(orgId).stream()
                .map(u -> UserView.of(u, userDeviceRepo.countByUser(u.id()),
                        charges.getOrDefault(u.id(), UserRepository.DEFAULT_CHARGE_BDT)))
                .toList();
    }

    @PostMapping("/me/users")
    public ResponseEntity<UserView> createUser(@Valid @RequestBody UserCreate body) {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();

        // An email, a mobile number, or both: whichever the person will sign in with.
        String email = body.email() == null || body.email().isBlank() ? null : body.email().trim();
        String phone = body.phone() == null || body.phone().isBlank() ? null : body.phone().trim();
        if (email == null && phone == null) {
            throw new DomainException("EMAIL_OR_PHONE_REQUIRED", "Give an email or a mobile number");
        }
        if (email != null && userRepo.findByEmail(email).isPresent()) {
            throw new DomainException("EMAIL_TAKEN", "Email already in use");
        }
        if (phone != null) requireFreePhone(phone, null);
        String role = normalizeRole(body.role());
        requireMayGrant(role);
        Integer charge = requireMaySetCharge(body.subscriptionChargeBdt());
        UUID id = userRepo.createInOrg(orgId, email, phone,
                passwordEncoder.encode(body.password()), body.fullName(), role);
        if (charge != null) userRepo.updateCharge(id, orgId, charge);
        User created = userRepo.findById(id).orElseThrow();

        liveAudience.invalidate(TenantContext.requireOrgId());
        audit.record("USER_CREATE", "user", id.toString(),
                Map.of("email", created.loginName(), "role", role,
                        "subscriptionChargeBdt", charge != null ? charge : UserRepository.DEFAULT_CHARGE_BDT));
        return ResponseEntity.status(HttpStatus.CREATED).body(view(created));
    }

    @PatchMapping("/me/users/{id}")
    public UserView updateUser(@PathVariable UUID id, @RequestBody UserUpdate body) {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();

        User existing = userRepo.findById(id)
                .orElseThrow(() -> new NotFoundException("user", id.toString()));
        if (!orgId.equals(existing.orgId())) {
            throw new NotFoundException("user", id.toString());
        }

        // A super admin account (its role, password, active flag) is managed by super admins only;
        // otherwise an org admin could reset one's password and sign in as a super admin.
        requireMayManage(existing);
        String role = body.role() == null ? null : normalizeRole(body.role());
        if (role != null && !role.equals(existing.role())) {
            if (id.equals(TenantContext.currentUserId())) {
                throw new DomainException("SELF_ROLE_CHANGE", "You cannot change your own role");
            }
            requireMayGrant(role);
        }
        if (body.phone() != null) {
            String phone = body.phone().trim();
            if (phone.isEmpty()) {
                if (existing.email() == null) {
                    throw new DomainException("PHONE_REQUIRED", "This user signs in with the mobile number; it cannot be removed");
                }
            } else if (!java.util.Objects.equals(LoginId.phoneKey(phone), LoginId.phoneKey(existing.phone()))) {
                requireFreePhone(phone, id);
            }
        }
        Integer charge = requireMaySetCharge(body.subscriptionChargeBdt());
        userRepo.update(id, orgId, body.fullName(), body.phone() == null ? null : body.phone().trim(), role, body.isActive());
        if (charge != null) userRepo.updateCharge(id, orgId, charge);

        if (body.password() != null && !body.password().isBlank()) {
            if (body.password().length() < 8) {
                throw new DomainException("WEAK_PASSWORD", "Password must be at least 8 characters");
            }
            userRepo.updatePassword(id, orgId, passwordEncoder.encode(body.password()));
        }
        // An admin-set password or a switched-off account ends that user's sessions: without this
        // a stolen or shared phone kept working on its refresh token for weeks.
        boolean passwordSet = body.password() != null && !body.password().isBlank();
        if (passwordSet || Boolean.FALSE.equals(body.isActive())) {
            refreshRepo.revokeAllForUser(id);
        }

        User updated = userRepo.findById(id).orElseThrow();
        liveAudience.invalidate(TenantContext.requireOrgId());
        audit.record("USER_UPDATE", "user", id.toString(),
                Map.of("fields", nonNullFields(body), "passwordChanged",
                        body.password() != null && !body.password().isBlank()));
        return view(updated);
    }

    /**
     * A mobile number is something a person signs in with, so a new or changed one must be a real
     * number and not already on another account (in any organization: sign-in is not per organization).
     */
    private void requireFreePhone(String phone, UUID self) {
        if (!LoginId.validPhone(phone)) {
            throw new DomainException("INVALID_PHONE", "Enter the mobile number with 10 to 15 digits, for example 01712345678");
        }
        boolean taken = userRepo.findByPhoneKey(LoginId.phoneKey(phone)).stream().anyMatch(u -> !u.id().equals(self));
        if (taken) {
            throw new DomainException("PHONE_TAKEN", "This mobile number is already used by another user");
        }
    }

    @DeleteMapping("/me/users/{id}")
    public ResponseEntity<Void> disableUser(@PathVariable UUID id) {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();
        UUID self = TenantContext.currentUserId();
        if (id.equals(self)) {
            throw new DomainException("SELF_DISABLE",
                    "You cannot disable your own account");
        }
        userRepo.findById(id).filter(u -> orgId.equals(u.orgId())).ifPresent(OrgController::requireMayManage);
        int rows = userRepo.softDelete(id, orgId);
        if (rows == 0) {
            throw new NotFoundException("user", id.toString());
        }
        refreshRepo.revokeAllForUser(id);   // a disabled account must not keep refreshing its session
        liveAudience.invalidate(TenantContext.requireOrgId());
        audit.record("USER_DISABLE", "user", id.toString(), null);
        return ResponseEntity.noContent().build();
    }

    // ─────────────────────────────────────────────────────────────
    // User-Device Assignments
    // ─────────────────────────────────────────────────────────────

    /**
     * Get devices assigned to a specific user.
     */
    @GetMapping("/me/users/{userId}/devices")
    public List<String> getUserDevices(@PathVariable UUID userId) {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();
        verifyUserInOrg(userId, orgId);
        return userDeviceRepo.getDeviceImeis(userId);
    }

    /**
     * Assign devices to a user.
     */
    @PostMapping("/me/users/{userId}/devices")
    public ResponseEntity<List<String>> assignDevices(
            @PathVariable UUID userId,
            @Valid @RequestBody AssignDevicesRequest body) {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();
        UUID assignedBy = TenantContext.currentUserId();

        verifyUserInOrg(userId, orgId);
        verifyDevicesInOrg(body.deviceImeis(), orgId);

        userDeviceRepo.assignMultiple(userId, body.deviceImeis(), assignedBy);

        liveAudience.invalidate(TenantContext.requireOrgId());
        audit.record("USER_DEVICES_ASSIGN", "user", userId.toString(),
                Map.of("devices", body.deviceImeis()));

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(userDeviceRepo.getDeviceImeis(userId));
    }

    /**
     * Set (replace) all device assignments for a user.
     */
    @PatchMapping("/me/users/{userId}/devices")
    public List<String> setUserDevices(
            @PathVariable UUID userId,
            @Valid @RequestBody SetUserDevicesRequest body) {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();
        UUID assignedBy = TenantContext.currentUserId();

        verifyUserInOrg(userId, orgId);
        if (body.deviceImeis() != null && !body.deviceImeis().isEmpty()) {
            verifyDevicesInOrg(body.deviceImeis(), orgId);
        }

        List<String> imeis = body.deviceImeis() == null ? List.of() : body.deviceImeis();
        userDeviceRepo.replaceAssignments(userId, imeis, assignedBy);

        liveAudience.invalidate(TenantContext.requireOrgId());
        audit.record("USER_DEVICES_SET", "user", userId.toString(),
                Map.of("devices", imeis));

        return userDeviceRepo.getDeviceImeis(userId);
    }

    /**
     * Unassign a specific device from a user.
     */
    @DeleteMapping("/me/users/{userId}/devices/{imei}")
    public ResponseEntity<Void> unassignDevice(
            @PathVariable UUID userId,
            @PathVariable String imei) {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();

        verifyUserInOrg(userId, orgId);

        userDeviceRepo.unassign(userId, imei);

        liveAudience.invalidate(TenantContext.requireOrgId());
        audit.record("USER_DEVICE_UNASSIGN", "user", userId.toString(),
                Map.of("device", imei));

        return ResponseEntity.noContent().build();
    }

    /**
     * Update user's seeAllDevices setting.
     */
    @PatchMapping("/me/users/{userId}/see-all-devices")
    public UserView updateSeeAllDevices(
            @PathVariable UUID userId,
            @Valid @RequestBody UpdateSeeAllDevicesRequest body) {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();

        User user = verifyUserInOrg(userId, orgId);

        userRepo.updateSeeAllDevices(userId, orgId, body.seeAllDevices());

        liveAudience.invalidate(TenantContext.requireOrgId());
        audit.record("USER_SEE_ALL_DEVICES_UPDATE", "user", userId.toString(),
                Map.of("seeAllDevices", body.seeAllDevices()));

        User updated = userRepo.findById(userId).orElseThrow();
        return view(updated);
    }

    /**
     * Get all org devices with user assignment info (for assignment UI).
     */
    @GetMapping("/me/devices/assignments")
    public List<Map<String, Object>> getDeviceAssignments() {
        requireAdmin();
        UUID orgId = TenantContext.requireOrgId();

        List<Device> devices = deviceRepo.listForOrg(orgId);
        List<User> users = userRepo.listByOrg(orgId);

        return devices.stream().map(d -> {
            List<UUID> assignedUserIds = userDeviceRepo.getUserIds(d.imei());
            List<Map<String, Object>> assignedUsers = users.stream()
                    .filter(u -> assignedUserIds.contains(u.id()))
                    .map(u -> Map.<String, Object>of(
                            "id", u.id(),
                            "email", u.loginName(),
                            "fullName", u.fullName() != null ? u.fullName() : ""))
                    .toList();

            return Map.<String, Object>of(
                    "imei", d.imei(),
                    "name", d.name() != null ? d.name() : "",
                    "vehiclePlate", d.vehiclePlate() != null ? d.vehiclePlate() : "",
                    "assignedUsers", assignedUsers);
        }).toList();
    }

    private User verifyUserInOrg(UUID userId, UUID orgId) {
        User user = userRepo.findById(userId)
                .orElseThrow(() -> new NotFoundException("user", userId.toString()));
        if (!orgId.equals(user.orgId())) {
            throw new NotFoundException("user", userId.toString());
        }
        return user;
    }

    private void verifyDevicesInOrg(List<String> imeis, UUID orgId) {
        for (String imei : imeis) {
            Device device = deviceRepo.findByImei(imei)
                    .orElseThrow(() -> new NotFoundException("device", imei));
            if (!orgId.equals(device.orgId())) {
                throw new DomainException("DEVICE_NOT_IN_ORG",
                        "Device " + imei + " does not belong to this organization");
            }
        }
    }

    private static void requireAdmin() {
        TenantContext.requireAdmin();
    }

    private UserView view(User u) {
        return UserView.of(u, userDeviceRepo.countByUser(u.id()), userRepo.chargeOf(u.id()));
    }

    /**
     * The monthly subscription charge (V41) is the price a customer pays, so only a SUPER_ADMIN sets
     * it; from anyone else a value is refused instead of silently dropped. Null = not sent.
     */
    static Integer requireMaySetCharge(Integer chargeBdt) {
        if (chargeBdt == null) return null;
        if (!ROLE_SUPER.equals(TenantContext.currentRole())) {
            throw new ForbiddenException("Only a Super Admin can set the subscription charge");
        }
        if (chargeBdt < 0 || chargeBdt > 100_000) {
            throw new DomainException("INVALID_CHARGE", "The subscription charge must be between 0 and 100000 BDT");
        }
        return chargeBdt;
    }

    /**
     * Only a SUPER_ADMIN may make someone a SUPER_ADMIN. Until 2026-11-04 any ORG_ADMIN could, so a
     * school or family admin could give themselves access to every organization.
     */
    static void requireMayGrant(String role) {
        if (ROLE_SUPER.equals(role) && !ROLE_SUPER.equals(TenantContext.currentRole())) {
            throw new ForbiddenException("Only a Super Admin can give the Super Admin role");
        }
    }

    /** Only a SUPER_ADMIN may change, reset the password of, or disable a SUPER_ADMIN account. */
    static void requireMayManage(User target) {
        if (ROLE_SUPER.equals(target.role()) && !ROLE_SUPER.equals(TenantContext.currentRole())) {
            throw new ForbiddenException("Only a Super Admin can change a Super Admin account");
        }
    }

    private static String normalizeRole(String role) {
        String r = role == null ? "" : role.trim().toUpperCase();
        return switch (r) {
            case "SUPER_ADMIN", "ORG_ADMIN", "ORG_USER" -> r;
            default -> throw new DomainException("INVALID_ROLE",
                    "Role must be one of SUPER_ADMIN, ORG_ADMIN, ORG_USER");
        };
    }

    private static List<String> nonNullFields(Object record) {
        var fields = new java.util.ArrayList<String>();
        for (var c : record.getClass().getRecordComponents()) {
            try {
                Object v = c.getAccessor().invoke(record);
                if (v != null) fields.add(c.getName());
            } catch (Exception ignored) { /* skip */ }
        }
        return fields;
    }
}
