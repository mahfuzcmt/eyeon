package com.webinnovation.eyeon.util;

import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Today's date for everything about subscriptions: the Bangladesh calendar day, whatever zone the
 * server runs in. The backend container runs in UTC, so a plain {@code LocalDate.now()} is still
 * on yesterday between midnight and 6 AM in Dhaka.
 */
public final class BillingDay {

    public static final ZoneId ZONE = ZoneId.of("Asia/Dhaka");

    private BillingDay() {}

    public static LocalDate today() {
        return LocalDate.now(ZONE);
    }
}
