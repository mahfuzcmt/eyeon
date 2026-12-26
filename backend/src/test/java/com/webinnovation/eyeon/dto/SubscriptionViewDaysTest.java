package com.webinnovation.eyeon.dto;

import com.webinnovation.eyeon.dto.SubscriptionDtos.SubscriptionView;
import com.webinnovation.eyeon.repository.SubscriptionRepository.Subscription;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class SubscriptionViewDaysTest {

    private static SubscriptionView view(LocalDate today, LocalDate due) {
        Subscription s = new Subscription(UUID.randomUUID(), UUID.randomUUID(), "864290069990100", "TRIAL", 0,
                today.minusDays(5), due, "ACTIVE", true, Instant.now(), Instant.now());
        return SubscriptionView.of(s, "ACTIVE", today);
    }

    /** The case from the owner's phone, 2026-12-26: due 31 Jan 2027 was shown as "6 days left". */
    @Test
    void daysAreCountedAcrossAMonthBoundary() {
        SubscriptionView v = view(LocalDate.of(2026, 12, 26), LocalDate.of(2027, 1, 31));
        assertThat(v.daysUntilDue()).isEqualTo(36);
        assertThat(v.isExpiringSoon()).isFalse();
        assertThat(v.isExpired()).isFalse();
    }

    @Test
    void aWeekOrLessIsExpiringSoon() {
        SubscriptionView v = view(LocalDate.of(2026, 12, 26), LocalDate.of(2027, 1, 2));
        assertThat(v.daysUntilDue()).isEqualTo(7);
        assertThat(v.isExpiringSoon()).isTrue();
    }

    @Test
    void overdueByMoreThanAMonthIsNegativeAndExpired() {
        SubscriptionView v = view(LocalDate.of(2026, 12, 26), LocalDate.of(2026, 11, 20));
        assertThat(v.daysUntilDue()).isEqualTo(-36);
        assertThat(v.isExpiringSoon()).isFalse();
        assertThat(v.isExpired()).isTrue();
    }
}
