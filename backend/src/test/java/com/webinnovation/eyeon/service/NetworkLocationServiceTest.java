package com.webinnovation.eyeon.service;

import com.webinnovation.eyeon.protocol.LocationData;
import com.webinnovation.eyeon.protocol.NetworkScan;
import com.webinnovation.eyeon.service.CellLocationService.CellLocation;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Indoor positions from Wi-Fi / cell scans. The rules that matter: a usable Wi-Fi estimate is
 * stored like a fix, and a tracker that stays put does not cost a geolocation request every
 * ten seconds.
 */
class NetworkLocationServiceTest {

    private static final String IMEI = "868322070079370";
    private final UUID orgId = UUID.randomUUID();

    private CellLocationService geolocation;
    private LocationService locationService;
    private DeviceService deviceService;
    private NetworkLocationService service;

    @BeforeEach
    void setUp() {
        geolocation = mock(CellLocationService.class);
        locationService = mock(LocationService.class);
        deviceService = mock(DeviceService.class);
        when(geolocation.canLocateScans()).thenReturn(true);
        service = new NetworkLocationService(geolocation, locationService, deviceService);
    }

    private static NetworkScan scan(String... macs) {
        List<NetworkScan.Wifi> wifi = Arrays.stream(macs).map(m -> new NetworkScan.Wifi(m, -60)).toList();
        return new NetworkScan(Instant.parse("2026-10-01T06:46:38Z"), 470, 2, "lte",
                List.of(new NetworkScan.Cell(48111, 33526800L, 55)), wifi);
    }

    private static CellLocation at(double lat, double lng, int accuracy) {
        CellLocation c = new CellLocation();
        c.setLatitude(lat);
        c.setLongitude(lng);
        c.setAccuracyMeters(accuracy);
        c.setSource("google");
        return c;
    }

    @Test
    void a_precise_wifi_estimate_is_stored_like_a_fix() {
        when(geolocation.locate(any())).thenReturn(Optional.of(at(23.7806, 90.4074, 35)));

        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb", "cc"), new byte[] {1});

        ArgumentCaptor<LocationData> saved = ArgumentCaptor.forClass(LocationData.class);
        verify(locationService).saveAndBroadcast(saved.capture());
        LocationData loc = saved.getValue();
        assertTrue(loc.isValid());
        assertEquals("WIFI", loc.getPositionSource());
        assertEquals(35, loc.getAccuracyMeters());
        assertEquals(23.7806, loc.getLatitude());
        assertEquals(Instant.parse("2026-10-01T06:46:38Z"), loc.getTimestamp());
        assertEquals(33526800L, loc.getCellId());
        assertEquals(orgId, loc.getOrgId());
    }

    @Test
    void a_coarse_estimate_is_stored_as_approximate() {
        when(geolocation.locate(any())).thenReturn(Optional.of(at(23.78, 90.40, 1400)));

        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb"), new byte[0]);

        ArgumentCaptor<LocationData> saved = ArgumentCaptor.forClass(LocationData.class);
        verify(locationService).saveAndBroadcast(saved.capture());
        assertFalse(saved.getValue().isValid());
        assertEquals("LBS", saved.getValue().getPositionSource());
    }

    @Test
    void a_tracker_that_stays_put_reuses_the_position_without_asking_again() {
        when(geolocation.locate(any())).thenReturn(Optional.of(at(23.7806, 90.4074, 35)));

        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb", "cc", "dd"), new byte[0]);
        // Ten seconds later: two access points dropped out, a new one appeared.
        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb", "ee"), new byte[0]);

        verify(geolocation, times(1)).locate(any());
        verify(locationService, times(2)).saveAndBroadcast(any());
    }

    @Test
    void new_surroundings_within_the_minimum_interval_only_refresh_presence() {
        when(geolocation.locate(any())).thenReturn(Optional.of(at(23.7806, 90.4074, 35)));

        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb", "cc"), new byte[0]);
        service.onScan(IMEI, orgId, 0xA2, scan("xx", "yy", "zz"), new byte[0]);

        verify(geolocation, times(1)).locate(any());
        verify(locationService, times(1)).saveAndBroadcast(any());
        verify(deviceService).markOnline(IMEI);
    }

    @Test
    void the_cell_only_twin_of_a_wifi_scan_is_not_resolved_separately() {
        when(geolocation.locate(any())).thenReturn(Optional.of(at(23.7806, 90.4074, 35)));

        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb", "cc"), new byte[0]);
        service.onScan(IMEI, orgId, 0xA1, scan(), new byte[0]);

        verify(geolocation, times(1)).locate(any());
        verify(locationService, times(1)).saveAndBroadcast(any());
        verify(deviceService).markOnline(IMEI);
    }

    @Test
    void in_a_metro_car_the_wifi_answer_does_not_move_the_person_and_is_not_reused() {
        // Production, 2026-10-03: last GPS fix at 50 km/h near Shahbag, then GPS lost in the train.
        // The train's own access points come along, so Google keeps answering "Secretariat".
        service.noteGpsFix(IMEI, Instant.parse("2026-10-01T06:45:00Z"), 23.73141, 90.39691, 50);
        when(geolocation.locate(any())).thenReturn(Optional.of(at(23.72975, 90.40729, 40)));

        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb", "cc"), new byte[0]);

        ArgumentCaptor<LocationData> saved = ArgumentCaptor.forClass(LocationData.class);
        verify(locationService).saveAndBroadcast(saved.capture());
        assertFalse(saved.getValue().isValid(), "stored, but does not move the marker or check places");
        assertEquals("LBS", saved.getValue().getPositionSource());
    }

    @Test
    void a_wifi_answer_that_would_need_an_impossible_speed_is_not_trusted() {
        // Walking pace before, then an answer 10 km away 98 s later.
        service.noteGpsFix(IMEI, Instant.parse("2026-10-01T06:45:00Z"), 23.70, 90.40, 3);
        when(geolocation.locate(any())).thenReturn(Optional.of(at(23.79, 90.40, 30)));

        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb", "cc"), new byte[0]);

        ArgumentCaptor<LocationData> saved = ArgumentCaptor.forClass(LocationData.class);
        verify(locationService).saveAndBroadcast(saved.capture());
        assertFalse(saved.getValue().isValid());
    }

    @Test
    void after_walking_slowly_a_wifi_answer_is_trusted_as_before() {
        service.noteGpsFix(IMEI, Instant.parse("2026-10-01T06:45:00Z"), 23.7805, 90.4073, 4);
        when(geolocation.locate(any())).thenReturn(Optional.of(at(23.7806, 90.4074, 35)));

        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb", "cc"), new byte[0]);

        ArgumentCaptor<LocationData> saved = ArgumentCaptor.forClass(LocationData.class);
        verify(locationService).saveAndBroadcast(saved.capture());
        assertTrue(saved.getValue().isValid());
    }

    @Test
    void without_a_geolocation_service_nothing_is_stored_but_the_tracker_stays_online() {
        when(geolocation.canLocateScans()).thenReturn(false);
        when(geolocation.locate(any())).thenReturn(Optional.empty());

        service.onScan(IMEI, orgId, 0xA2, scan("aa", "bb", "cc"), new byte[0]);

        verify(locationService, never()).saveAndBroadcast(any());
        verify(deviceService).markOnline(IMEI);
    }

    // ---- A confident answer that cannot be true (production, watch 5168157771, 2026-12-21) ----

    private static final double[] SCHOOL = {23.7321359, 90.4202052};
    private static final double[] WRONG = {23.7163878, 90.4311943};   // 2.07 km away

    private static NetworkScan scanAt(String time, String... macs) {
        List<NetworkScan.Wifi> wifi = Arrays.stream(macs).map(m -> new NetworkScan.Wifi(m, -60)).toList();
        return new NetworkScan(Instant.parse("2026-12-21T" + time + "Z"), 470, 3, "lte",
                List.of(new NetworkScan.Cell(1166, 3494974L, 55)), wifi);
    }

    private LocationData report(String time, double[] answer, int accuracy, String... macs) {
        org.mockito.Mockito.clearInvocations(locationService);
        when(geolocation.locate(any())).thenReturn(Optional.of(at(answer[0], answer[1], accuracy)));
        Optional<LocationData> stored = service.onScan(IMEI, orgId, 0xA2, scanAt(time, macs), new byte[0], true);
        return stored.orElseThrow();
    }

    @Test
    void an_answer_far_away_from_the_same_access_points_is_not_shown() {
        // The access points and answers of the real episode.
        assertTrue(report("09:08:25", SCHOOL, 20, "10:5A:95:EA:D1:D1", "22:A5:3C:A9:0A:05",
                "CC:BA:BD:20:11:46", "FE:BA:BD:20:11:46", "7A:EC:B5:D6:03:A1").isValid());
        assertTrue(report("09:10:06", SCHOOL, 46, "CC:BA:BD:20:11:46", "FE:BA:BD:66:FB:26",
                "78:EC:B5:C6:03:A1", "12:5A:95:AB:05:B5").isValid());

        LocationData wrong = report("09:10:53", WRONG, 40, "10:5A:95:EA:D1:D1", "22:A5:3C:A9:0A:05",
                "CC:BA:BD:20:11:46", "FE:BA:BD:20:11:46", "7A:EC:B5:D6:03:A1");
        assertFalse(wrong.isValid(), "2 km away while hearing the school's own routers");

        assertTrue(report("09:13:28", SCHOOL, 12, "10:5A:95:EA:D1:D1", "FE:BA:BD:20:11:46",
                "78:20:51:4B:04:7E", "68:FF:7B:D5:A4:FA", "10:5A:95:EB:05:B5").isValid());
        assertFalse(report("09:16:50", WRONG, 26, "FE:BA:BD:20:11:46", "CC:BA:BD:20:11:46",
                "7A:EC:B5:D6:03:A1", "78:EC:B5:C6:03:A1", "10:5A:95:EB:05:B5").isValid());
        assertTrue(report("09:19:19", SCHOOL, 20, "10:5A:95:EA:D1:D1", "0C:80:63:0A:52:BE",
                "FE:BA:BD:20:11:46", "CA:E2:26:E0:B9:86", "10:5A:95:EB:05:B5").isValid());
    }

    /** Two accepted scans at the school, so that a third can match the place without matching the last scan. */
    private void settleAtSchool() {
        assertTrue(report("09:00:00", SCHOOL, 20, "aa", "bb", "cc", "dd").isValid());
        assertTrue(report("09:01:00", SCHOOL, 20, "ee", "ff", "gg", "aa").isValid());
    }

    @Test
    void a_doubted_answer_is_asked_again_instead_of_reused() {
        settleAtSchool();
        assertFalse(report("09:02:00", WRONG, 40, "bb", "cc", "dd", "hh").isValid());
        org.mockito.Mockito.clearInvocations(geolocation);
        when(geolocation.locate(any())).thenReturn(Optional.of(at(SCHOOL[0], SCHOOL[1], 20)));

        // The same access points as the doubted scan: the doubted answer must not be reused.
        Optional<LocationData> next = service.onScan(IMEI, orgId, 0xA2,
                scanAt("09:03:00", "bb", "cc", "dd", "hh"), new byte[0], true);

        verify(geolocation).locate(any());
        assertTrue(next.orElseThrow().isValid());
        assertEquals(SCHOOL[0], next.get().getLatitude());
    }

    @Test
    void repeated_wrong_answers_from_the_same_access_points_stay_hidden() {
        settleAtSchool();
        assertFalse(report("09:02:00", WRONG, 40, "bb", "cc", "dd", "hh").isValid());
        assertFalse(report("09:03:00", WRONG, 40, "bb", "cc", "dd", "hh").isValid());
        assertFalse(report("09:04:00", WRONG, 40, "aa", "ee", "ff", "ii").isValid());
        assertTrue(report("09:05:00", SCHOOL, 20, "aa", "ee", "ff", "ii").isValid());
    }

    @Test
    void access_points_that_travel_along_do_not_freeze_the_marker_for_good() {
        settleAtSchool();
        assertFalse(report("09:02:00", WRONG, 40, "bb", "cc", "dd", "hh").isValid());
        assertFalse(report("09:04:00", WRONG, 40, "bb", "cc", "dd", "jj").isValid());
        assertTrue(report("09:07:30", WRONG, 40, "bb", "cc", "dd", "kk").isValid(),
                "five minutes of answers away from the old place are believed");
    }

    @Test
    void a_real_move_to_new_access_points_is_shown_at_once() {
        report("09:00:00", SCHOOL, 20, "aa", "bb", "cc", "dd");
        // 2 km in ten minutes, none of the school's access points.
        assertTrue(report("09:10:00", WRONG, 40, "xx", "yy", "zz").isValid());
    }

    @Test
    void an_impossible_jump_to_new_access_points_needs_a_second_answer() {
        report("09:00:00", SCHOOL, 20, "aa", "bb", "cc", "dd");
        assertFalse(report("09:00:40", WRONG, 40, "xx", "yy", "zz").isValid(), "2 km in 40 s");
        assertTrue(report("09:01:30", WRONG, 40, "xx", "yy", "ww").isValid(), "the next answer agrees");
    }

    @Test
    void a_gps_fix_elsewhere_forgets_the_old_place() {
        report("09:00:00", SCHOOL, 20, "aa", "bb", "cc", "dd");
        service.noteGpsFix(IMEI, Instant.parse("2026-12-21T09:20:00Z"), WRONG[0], WRONG[1], 0);
        assertTrue(report("09:21:00", WRONG, 40, "aa", "bb", "cc").isValid());
    }
}
