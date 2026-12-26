package com.webinnovation.eyeon.service;

import com.webinnovation.eyeon.repository.SubscriptionRepository.SubInfo;
import com.webinnovation.eyeon.util.BillingDay;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;

class SubscriptionServiceDatesTest {

    private static final LocalDate DUE = LocalDate.of(2027, 1, 31);

    @Test
    void theBillingDayIsTheBangladeshCalendarDay() {
        // 2:10 AM in Dhaka on 26 Dec is still 25 Dec, 20:10, in UTC (the server's zone).
        Instant at = Instant.parse("2026-12-25T20:10:00Z");
        assertThat(LocalDate.ofInstant(at, ZoneOffset.UTC)).isEqualTo(LocalDate.of(2026, 12, 25));
        assertThat(LocalDate.ofInstant(at, BillingDay.ZONE)).isEqualTo(LocalDate.of(2026, 12, 26));
    }

    @Test
    void activeUntilTheLastThreeDaysThenGraceThenSuspended() {
        SubInfo sub = new SubInfo("ACTIVE", DUE);
        assertThat(SubscriptionService.effectiveStatus(sub, DUE.minusDays(4))).isEqualTo("ACTIVE");
        assertThat(SubscriptionService.effectiveStatus(sub, DUE.minusDays(3))).isEqualTo("GRACE");
        assertThat(SubscriptionService.effectiveStatus(sub, DUE)).isEqualTo("GRACE");
        assertThat(SubscriptionService.effectiveStatus(sub, DUE.plusDays(1))).isEqualTo("SUSPENDED");
    }

    @Test
    void theDueDayItselfIsNotExpiredTheDayAfterIs() {
        SubInfo sub = new SubInfo("ACTIVE", DUE);
        assertThat(SubscriptionService.isExpired(sub, DUE)).isFalse();
        assertThat(SubscriptionService.isExpired(sub, DUE.plusDays(1))).isTrue();
    }

    @Test
    void suspendedAndCancelledAreExpiredWhateverTheDate() {
        assertThat(SubscriptionService.isExpired(new SubInfo("SUSPENDED", DUE), DUE.minusDays(20))).isTrue();
        assertThat(SubscriptionService.isExpired(new SubInfo("CANCELLED", DUE), DUE.minusDays(20))).isTrue();
    }
}
