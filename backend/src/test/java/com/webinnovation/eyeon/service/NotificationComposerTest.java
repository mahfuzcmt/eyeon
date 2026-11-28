package com.webinnovation.eyeon.service;

import com.webinnovation.eyeon.domain.Alarm;
import com.webinnovation.eyeon.service.NotificationComposer.Lang;
import com.webinnovation.eyeon.service.NotificationComposer.Message;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NotificationComposerTest {

    private final NotificationComposer composer = new NotificationComposer();

    /** 02:02 UTC = 08:02 in Dhaka. */
    private static final Instant MORNING = Instant.parse("2026-09-21T02:02:00Z");

    private static Alarm alarm(String type, String severity, Instant ts, Map<String, Object> meta) {
        return new Alarm(UUID.randomUUID(), UUID.randomUUID(), "864290061234567", type, severity,
                ts, 23.8103, 90.4125, false, null, null, null, null, meta, Instant.now());
    }

    @Test
    void a_named_route_is_called_by_its_name_and_an_info_alert_arrives_quietly() {
        Message en = composer.compose(alarm("ROUTE_NOT_TAKEN", "CRITICAL", MORNING,
                Map.of("geofenceName", "School", "direction", "TO", "routeName", "Home to School")), "Rafi", Lang.EN);
        assertEquals("🧭 Rafi did not take the usual route", en.title());
        assertEquals("Home to School · 8:02 AM · Tap to see where they are", en.body());
        assertEquals(NotificationComposer.CHANNEL_ALARMS, en.channelId());

        Message bn = composer.compose(alarm("ROUTE_NOT_TAKEN", "WARNING", MORNING,
                Map.of("geofenceName", "স্কুল", "direction", "TO")), "রাফি", Lang.BN);
        assertEquals("🧭 রাফি চেনা পথে নেই", bn.title());

        Message quiet = composer.compose(alarm("ROUTE_DEVIATION", "INFO", MORNING,
                Map.of("geofenceName", "School", "direction", "TO")), "Rafi", Lang.EN);
        assertEquals(NotificationComposer.CHANNEL_ARRIVALS, quiet.channelId());
    }

    @Test
    void a_stop_on_the_way_says_for_how_long() {
        Message en = composer.compose(alarm("ROUTE_STOPPED", "WARNING", MORNING,
                Map.of("geofenceName", "School", "direction", "TO", "routeName", "Home to School", "stopMinutes", 10)),
                "Rafi", Lang.EN);
        assertEquals("⏸️ Rafi has stopped on the way", en.title());
        assertEquals("Home to School · At one spot for 10 minutes · Tap to see where they are", en.body());
        Message bn = composer.compose(alarm("ROUTE_STOPPED", "WARNING", MORNING,
                Map.of("geofenceName", "স্কুল", "direction", "TO", "stopMinutes", 10)), "রাফি", Lang.BN);
        assertEquals("⏸️ রাফি পথে থেমে আছে", bn.title());
        assertEquals("স্কুল-এ যাওয়ার পথ · ১০ মিনিট ধরে একই জায়গায় · কোথায় আছে দেখতে ট্যাপ করুন", bn.body());
    }

    @Test
    void off_route_names_the_way_and_uses_the_alarm_channel() {
        Message bn = composer.compose(alarm("ROUTE_DEVIATION", "WARNING", MORNING,
                Map.of("geofenceName", "স্কুল", "direction", "TO")), "রাফি", Lang.BN);
        assertEquals("🧭 রাফি অন্য পথে যাচ্ছে", bn.title());
        assertEquals("স্কুল-এ যাওয়ার পথ · সকাল ৮:০২ · কোথায় আছে দেখতে ট্যাপ করুন", bn.body());
        assertEquals(NotificationComposer.CHANNEL_ALARMS, bn.channelId());

        Message en = composer.compose(alarm("BACK_ON_ROUTE", "INFO", MORNING,
                Map.of("geofenceName", "School", "direction", "FROM")), "Rafi", Lang.EN);
        assertEquals("✅ Rafi is back on the usual route", en.title());
        assertEquals("Way back from School · 8:02 AM", en.body());
        assertEquals(NotificationComposer.CHANNEL_ARRIVALS, en.channelId());
    }

    @Test
    void arrived_in_bengali_names_the_person_place_and_dhaka_time() {
        Message m = composer.compose(
                alarm("PLACE_ARRIVED", "INFO", MORNING, Map.of("geofenceName", "স্কুল")), "রাফি", Lang.BN);
        assertEquals("📍 রাফি এখন স্কুল-এ", m.title());
        assertEquals("পৌঁছানোর সময়: সকাল ৮:০২", m.body());
        assertEquals(NotificationComposer.CHANNEL_ARRIVALS, m.channelId());
    }

    @Test
    void arrived_in_english() {
        Message m = composer.compose(
                alarm("PLACE_ARRIVED", "INFO", MORNING, Map.of("geofenceName", "School")), "Rafi", Lang.EN);
        assertEquals("📍 Rafi reached School", m.title());
        assertEquals("Arrived at 8:02 AM", m.body());
    }

    @Test
    void left_uses_the_calm_channel_in_both_languages() {
        Instant afternoon = Instant.parse("2026-09-21T08:31:00Z"); // 14:31 Dhaka
        Message bn = composer.compose(
                alarm("PLACE_LEFT", "INFO", afternoon, Map.of("geofenceName", "স্কুল")), "রাফি", Lang.BN);
        assertEquals("🚶 রাফি স্কুল থেকে বের হয়েছে", bn.title());
        assertEquals("বের হওয়ার সময়: দুপুর ২:৩১", bn.body());
        assertEquals(NotificationComposer.CHANNEL_ARRIVALS, bn.channelId());

        Message en = composer.compose(
                alarm("PLACE_LEFT", "INFO", afternoon, Map.of("geofenceName", "School")), "Rafi", Lang.EN);
        assertEquals("🚶 Rafi left School", en.title());
        assertEquals("Left at 2:31 PM", en.body());
    }

    @Test
    void boundary_exit_is_an_alarm_and_names_the_zone() {
        Message m = composer.compose(
                alarm("GEOFENCE_EXIT", "WARNING", MORNING, Map.of("geofenceName", "Dhanmondi")), "Dadu", Lang.EN);
        assertEquals("⚠️ Dadu is outside the safe area", m.title());
        assertTrue(m.body().startsWith("Dhanmondi · 8:02 AM"));
        assertEquals(NotificationComposer.CHANNEL_ALARMS, m.channelId());
    }

    /** Coming back inside is good news: INFO, on the calm channel, not the alarm one. */
    @Test
    void boundary_return_is_calm_news() {
        Message m = composer.compose(
                alarm("GEOFENCE_ENTER", "INFO", MORNING, Map.of("geofenceName", "Dhanmondi")), "Dadu", Lang.EN);
        assertEquals("✅ Dadu is back in the safe area", m.title());
        assertEquals(NotificationComposer.CHANNEL_ARRIVALS, m.channelId());
    }

    @Test
    void not_arrived_names_the_place_and_the_expected_time() {
        Message en = composer.compose(
                alarm("NOT_ARRIVED", "WARNING", MORNING, Map.of("geofenceName", "School")), "Rafi", Lang.EN);
        assertEquals("⏰ Rafi has not reached School", en.title());
        assertTrue(en.body().startsWith("Expected by 8:02 AM"));
        assertEquals(NotificationComposer.CHANNEL_ALARMS, en.channelId());

        Message bn = composer.compose(
                alarm("NOT_ARRIVED", "WARNING", MORNING, Map.of("geofenceName", "School")), "রাফি", Lang.BN);
        assertEquals("⏰ রাফি এখনো School-এ পৌঁছায়নি", bn.title());
    }

    @Test
    void on_time_and_late_messages_carry_the_actual_and_the_expected_time() {
        Map<String, Object> meta = Map.of("geofenceName", "School", "expectedTime", "08:00", "graceMinutes", 10);
        Message onTime = composer.compose(alarm("ARRIVED_ON_TIME", "INFO", MORNING, meta), "Rafi", Lang.EN);
        assertEquals("✅ Rafi reached School on time", onTime.title());
        assertEquals("Arrived 8:02 AM · Expected by 8:00 AM (+10 min)", onTime.body());
        assertEquals(NotificationComposer.CHANNEL_ARRIVALS, onTime.channelId());

        Message bn = composer.compose(alarm("ARRIVED_ON_TIME", "INFO", MORNING, meta), "রাফি", Lang.BN);
        assertEquals("✅ সময়মতো: রাফি এখন School-এ", bn.title());
        assertEquals("পৌঁছানো: সকাল ৮:০২ · নির্ধারিত সময়: সকাল ৮:০০ (+১০ মিনিট)", bn.body());

        Message missed = composer.compose(alarm("NOT_ARRIVED", "WARNING", MORNING, meta), "Rafi", Lang.EN);
        assertTrue(missed.body().startsWith("Expected by 8:00 AM (+10 min)"));

        Message late = composer.compose(alarm("LEFT_LATE", "INFO", MORNING, meta), "Rafi", Lang.EN);
        assertEquals("🕘 Rafi left School late", late.title());
        assertEquals("Left 8:02 AM · Expected to leave by 8:00 AM (+10 min)", late.body());

        assertEquals("🕘 দেরিতে: রাফি School থেকে বের হয়েছে",
                composer.compose(alarm("LEFT_LATE", "INFO", MORNING, meta), "রাফি", Lang.BN).title());
        assertEquals("✅ সময়মতো: রাফি School থেকে বের হয়েছে",
                composer.compose(alarm("LEFT_ON_TIME", "INFO", MORNING, meta), "রাফি", Lang.BN).title());
    }

    @Test
    void charge_reminder_is_calm_in_the_evening_and_urgent_in_the_morning() {
        Message evening = composer.compose(
                alarm("CHARGE_REMINDER", "INFO", MORNING, Map.of("reason", "EVENING", "batteryPercent", 30)), "Rafi", Lang.EN);
        assertEquals("🔋 Charge Rafi's tracker tonight", evening.title());
        assertEquals("Battery at 30%", evening.body());
        assertEquals(NotificationComposer.CHANNEL_ARRIVALS, evening.channelId());

        Message morning = composer.compose(
                alarm("CHARGE_REMINDER", "WARNING", MORNING, Map.of("reason", "MORNING", "batteryPercent", 20)), "Rafi", Lang.EN);
        assertEquals("🔋 Rafi's tracker may not last the day", morning.title());
        assertEquals(NotificationComposer.CHANNEL_ALARMS, morning.channelId());
    }

    @Test
    void missing_place_name_still_reads_as_a_sentence() {
        Message m = composer.compose(alarm("PLACE_ARRIVED", "INFO", MORNING, Map.of()), "Rafi", Lang.EN);
        assertEquals("📍 Rafi reached a saved place", m.title());
    }

    @Test
    void sos_is_never_worded_as_a_vehicle_alarm() {
        Message m = composer.compose(alarm("SOS", "CRITICAL", MORNING, Map.of()), "রাফি", Lang.BN);
        assertTrue(m.title().startsWith("🚨 SOS!"));
        assertFalse(m.body().toLowerCase().contains("vehicle"));
    }

    @Test
    void unknown_types_fall_back_to_a_generic_message() {
        Message m = composer.compose(alarm("POWER_CUT", "CRITICAL", MORNING, null), "Bike", Lang.EN);
        assertEquals("🚨 POWER CUT — Bike", m.title());
        assertEquals("8:02 AM · Tap for details", m.body());
    }

    @Test
    void midnight_and_noon_use_twelve_not_zero() {
        assertEquals("12:05 AM", NotificationComposer.formatTime(Instant.parse("2026-09-20T18:05:00Z"), Lang.EN));
        assertEquals("দুপুর ১২:০০", NotificationComposer.formatTime(Instant.parse("2026-09-21T06:00:00Z"), Lang.BN));
    }

    @Test
    void language_defaults_to_bengali() {
        assertEquals(Lang.BN, Lang.of(null));
        assertEquals(Lang.BN, Lang.of("bn-BD"));
        assertEquals(Lang.EN, Lang.of("en"));
        assertEquals(Lang.EN, Lang.of("en-US"));
    }
}
