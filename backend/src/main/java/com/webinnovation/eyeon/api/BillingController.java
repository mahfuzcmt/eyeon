package com.webinnovation.eyeon.api;

import com.webinnovation.eyeon.dto.SubscriptionDtos.SubscriptionView;
import com.webinnovation.eyeon.exception.NotFoundException;
import com.webinnovation.eyeon.repository.SubscriptionRepository.Subscription;
import com.webinnovation.eyeon.security.TenantContext;
import com.webinnovation.eyeon.service.DeviceAccessService;
import com.webinnovation.eyeon.service.SubscriptionService;
import com.webinnovation.eyeon.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * User billing endpoints - the subscriptions of the trackers the caller may see.
 *
 * <p>Privacy (CLAUDE.md §11.2a): a parent sees only the subscriptions of children assigned to
 * them; admins and {@code see_all_devices} users see the whole organization. Until 2026-11-04
 * every user got every subscription of the organization (other children's IMEIs, prices and
 * expiry dates).
 */
@RestController
@RequestMapping("/billing")
@RequiredArgsConstructor
public class BillingController {

    private final SubscriptionService subscriptionService;
    private final DeviceAccessService access;
    private final UserRepository userRepo;

    /** The bKash / Nagad number subscriptions are paid to (owner, 2026-12-26). */
    @Value("${eyeon.billing.pay-number:01710080662}")
    private String payNumber;

    /** List all subscriptions for the current org. */
    @GetMapping("/subscriptions")
    public List<SubscriptionView> listSubscriptions() {
        UUID orgId = TenantContext.requireOrgId();
        java.util.Set<String> visible = access.visibleForCurrentUser();
        return subscriptionService.listForOrg(orgId).stream()
                .filter(s -> DeviceAccessService.canSee(visible, s.deviceImei()))
                .map(s -> SubscriptionView.of(s, getEffectiveStatus(s)))
                .toList();
    }

    /** Get a single subscription by ID. */
    @GetMapping("/subscriptions/{id}")
    public SubscriptionView getSubscription(@PathVariable UUID id) {
        UUID orgId = TenantContext.requireOrgId();
        Subscription sub = subscriptionService.getById(orgId, id)
                .filter(s -> DeviceAccessService.canSee(access.visibleForCurrentUser(), s.deviceImei()))
                .orElseThrow(() -> new NotFoundException("subscription", id.toString()));
        return SubscriptionView.of(sub, subscriptionService.getEffectiveStatus(sub.deviceImei()));
    }

    /** Where the caller sends the money, and how much per tracker per month (V41). */
    public record PaymentInfoView(int monthlyChargeBdt, String payNumber, List<String> methods) {}

    /**
     * What the Subscription screen tells a user to do: send their monthly charge to the bKash /
     * Nagad number before the expiry date. There is no payment gateway; a person confirms it.
     */
    @GetMapping("/payment-info")
    public PaymentInfoView paymentInfo() {
        TenantContext.requireOrgId();
        return new PaymentInfoView(userRepo.chargeOf(TenantContext.currentUserId()), payNumber,
                List.of("bKash", "Nagad"));
    }

    private String getEffectiveStatus(Subscription sub) {
        return subscriptionService.getEffectiveStatus(sub.deviceImei());
    }
}
