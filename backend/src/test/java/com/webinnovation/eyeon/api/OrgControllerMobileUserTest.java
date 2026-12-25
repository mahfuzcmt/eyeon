package com.webinnovation.eyeon.api;

import com.webinnovation.eyeon.domain.User;
import com.webinnovation.eyeon.dto.OrgDtos.UserCreate;
import com.webinnovation.eyeon.dto.OrgDtos.UserUpdate;
import com.webinnovation.eyeon.exception.DomainException;
import com.webinnovation.eyeon.repository.DeviceRepository;
import com.webinnovation.eyeon.repository.OrganizationRepository;
import com.webinnovation.eyeon.repository.RefreshTokenRepository;
import com.webinnovation.eyeon.repository.UserDeviceRepository;
import com.webinnovation.eyeon.repository.UserRepository;
import com.webinnovation.eyeon.security.TenantContext;
import com.webinnovation.eyeon.service.AuditService;
import com.webinnovation.eyeon.ws.LiveAudience;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** A user with a mobile number and no email (V40): created, shown, and kept able to sign in. */
class OrgControllerMobileUserTest {

    private final UUID orgId = UUID.randomUUID();
    private final UUID me = UUID.randomUUID();
    private final UserRepository users = mock(UserRepository.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final OrgController controller = new OrgController(mock(OrganizationRepository.class),
            mock(LiveAudience.class), users, mock(UserDeviceRepository.class), mock(DeviceRepository.class),
            encoder, mock(AuditService.class), mock(RefreshTokenRepository.class));

    private User user(UUID id, String email, String phone) {
        User u = new User(id, orgId, email, phone, "hash", "Name", "ORG_USER", true, false, null,
                Instant.now(), Instant.now());
        when(users.findById(id)).thenReturn(Optional.of(u));
        return u;
    }

    @BeforeEach
    void admin() {
        TenantContext.set(orgId, me, "ORG_ADMIN");
        when(encoder.encode(anyString())).thenReturn("hash");
        when(users.findByEmail(anyString())).thenReturn(Optional.empty());
        when(users.findByPhoneKey(anyString())).thenReturn(List.of());
    }

    @AfterEach
    void clear() {
        TenantContext.clear();
    }

    private String code(Runnable call) {
        return assertThrows(DomainException.class, call::run).getCode();
    }

    @Test
    void a_user_can_be_created_with_a_mobile_number_and_no_email() {
        UUID created = UUID.randomUUID();
        when(users.createInOrg(eq(orgId), isNull(), eq("01712345678"), anyString(), eq("Rafi's mother"), eq("ORG_USER")))
                .thenReturn(created);
        user(created, null, "01712345678");

        var view = controller.createUser(new UserCreate("  ", " 01712345678 ", "Rafi's mother", "ORG_USER", "password1")).getBody();

        // Clients were written when an email always existed: they get the number in its place.
        assertEquals("01712345678", view.email());
    }

    @Test
    void neither_an_email_nor_a_number_is_refused() {
        assertEquals("EMAIL_OR_PHONE_REQUIRED",
                code(() -> controller.createUser(new UserCreate(null, "", "X", "ORG_USER", "password1"))));
        verify(users, never()).createInOrg(any(), any(), any(), any(), any(), any());
    }

    @Test
    void a_number_that_is_not_one_or_is_already_used_is_refused() {
        assertEquals("INVALID_PHONE",
                code(() -> controller.createUser(new UserCreate(null, "12345", "X", "ORG_USER", "password1"))));

        User holder = user(UUID.randomUUID(), "a@x.test", "+8801712345678");
        when(users.findByPhoneKey("1712345678")).thenReturn(List.of(holder));
        assertEquals("PHONE_TAKEN",
                code(() -> controller.createUser(new UserCreate("b@x.test", "01712-345678", "X", "ORG_USER", "password1"))));
        verify(users, never()).createInOrg(any(), any(), any(), any(), any(), any());
    }

    @Test
    void the_number_of_a_user_without_an_email_cannot_be_removed_but_can_be_rewritten() {
        UUID id = UUID.randomUUID();
        User u = user(id, null, "01712345678");
        when(users.findByPhoneKey("1712345678")).thenReturn(List.of(u));

        assertEquals("PHONE_REQUIRED", code(() -> controller.updateUser(id, new UserUpdate(null, "", null, null, null))));
        // The same number written another way is not "taken" by the user themselves.
        controller.updateUser(id, new UserUpdate(null, "+880 1712-345678", null, null, null));
        verify(users).update(id, orgId, null, "+880 1712-345678", null, null);
    }
}
