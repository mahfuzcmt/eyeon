package com.webinnovation.eyeon.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.webinnovation.eyeon.service.RoutePlanner.Kind;
import com.webinnovation.eyeon.service.RoutePlanner.Piece;
import com.webinnovation.eyeon.service.RoutePlanner.Pt;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RoutePlannerTest {

    private static final Instant T0 = Instant.parse("2026-10-03T16:09:00Z");

    private static Pt gps(int s, double northM, int speed) {
        return new Pt(T0.plusSeconds(s), 23.73 + northM / 111_000, 90.41, speed, true);
    }

    private static Pt wifi(int s, double northM) {
        return new Pt(T0.plusSeconds(s), 23.73 + northM / 111_000, 90.41, 0, false);
    }

    @Test
    void gps_every_ten_seconds_is_one_solid_track_and_a_wifi_step_is_dashed() {
        List<Pt> pts = new ArrayList<>();
        for (int s = 0; s <= 60; s += 10) pts.add(gps(s, s * 13, 48));
        pts.add(wifi(75, 2000));

        List<Piece> pieces = RoutePlanner.plan(pts);

        assertEquals(2, pieces.size());
        assertEquals(Kind.TRACK, pieces.get(0).kind());
        assertEquals(7, pieces.get(0).points().size());
        assertEquals(48, pieces.get(0).medianSpeedKmh());
        assertEquals(Kind.ESTIMATE, pieces.get(1).kind());
        assertEquals(pieces.get(0).to(), pieces.get(1).from(), "pieces share their end points");
    }

    @Test
    void a_silence_of_more_than_two_minutes_is_dashed_and_jitter_is_dropped() {
        List<Pt> pts = List.of(gps(0, 0, 3), gps(10, 5, 3), gps(20, 30, 3), gps(400, 400, 3), gps(410, 420, 3));

        List<Piece> pieces = RoutePlanner.plan(pts);

        assertEquals(List.of(Kind.TRACK, Kind.ESTIMATE, Kind.TRACK), pieces.stream().map(Piece::kind).toList());
        assertEquals(2, pieces.get(0).points().size(), "the 5 m wobble is not a point");
    }

    /** Watch 1378748302 on production, 2026-12-25 19:36-19:53 Dhaka: on one spot the whole time. */
    @Test
    void a_still_watch_with_stray_fixes_between_wifi_positions_draws_no_star() {
        Instant t = Instant.parse("2026-12-25T13:36:32Z");
        // {seconds, lat, lng, speed, 1 = GPS}
        double[][] rows = {
                {0, 23.732426, 90.421302, 0, 1}, {53, 23.732155, 90.420201, 0, 0}, {100, 23.732129, 90.420208, 0, 0},
                {154, 23.732813, 90.420744, 0, 0}, {202, 23.732155, 90.420200, 0, 0}, {255, 23.732155, 90.420200, 0, 0},
                {302, 23.731923, 90.419572, 3, 1}, {355, 23.732155, 90.420200, 0, 0}, {402, 23.732403, 90.420915, 7, 1},
                {456, 23.732155, 90.420200, 0, 0}, {503, 23.732084, 90.420061, 2, 1}, {555, 23.732155, 90.420200, 0, 0},
                {602, 23.732238, 90.420796, 11, 1}, {656, 23.732155, 90.420200, 0, 0}, {703, 23.732813, 90.420744, 0, 0},
                {757, 23.732813, 90.420744, 0, 0}, {803, 23.732056, 90.420234, 2, 1}, {856, 23.732813, 90.420744, 0, 0},
                {904, 23.732813, 90.420744, 0, 0}, {957, 23.732163, 90.420197, 0, 0}, {1004, 23.732163, 90.420197, 0, 0},
        };
        List<Pt> pts = new ArrayList<>();
        for (double[] r : rows) pts.add(new Pt(t.plusSeconds((long) r[0]), r[1], r[2], (int) r[3], r[4] == 1));

        List<Piece> pieces = RoutePlanner.plan(pts);

        // Only the way in from the first fix is left; before, 14 lines of up to 116 m out and back.
        long points = pieces.stream().mapToLong(p -> p.points().size()).sum();
        assertTrue(points <= 2, "points drawn: " + points);
    }

    /** The same watch, 19:31-19:35 Dhaka: two weak GPS fixes 100 s apart drew a solid 45 m line and a dashed one back. */
    @Test
    void two_stray_gps_fixes_in_a_row_at_a_still_spot_are_not_a_track() {
        Instant t = Instant.parse("2026-12-25T13:30:44Z");
        List<Pt> pts = List.of(
                new Pt(t, 23.732152, 90.420205, 0, false),
                new Pt(t.plusSeconds(47), 23.732035, 90.420215, 6, true),
                new Pt(t.plusSeconds(100), 23.732152, 90.420205, 0, false),
                new Pt(t.plusSeconds(147), 23.732308, 90.420547, 3, true),
                new Pt(t.plusSeconds(201), 23.732152, 90.420205, 0, false),
                new Pt(t.plusSeconds(301), 23.732152, 90.420205, 0, false));

        List<Piece> pieces = RoutePlanner.plan(pts);

        assertTrue(pieces.stream().noneMatch(p -> p.kind() == Kind.TRACK), "no solid line");
        assertTrue(pieces.stream().flatMap(p -> p.points().stream())
                .allMatch(p -> StayDetector.meters(p.lat(), p.lng(), 23.732152, 90.420205) < 30), "nothing drawn away from the spot");
    }

    @Test
    void a_walk_that_turns_round_keeps_its_far_end() {
        // 13 m per fix out to 130 m and back along the same line: a GPS track is left as it is.
        List<Pt> pts = new ArrayList<>();
        for (int i = 0; i <= 10; i++) pts.add(gps(i * 10, i * 13, 5));
        for (int i = 9; i >= 0; i--) pts.add(gps(200 - i * 10, i * 13, 5));

        List<Piece> pieces = RoutePlanner.plan(pts);

        double far = pieces.stream().flatMap(p -> p.points().stream()).mapToDouble(Pt::lat).max().orElse(0);
        assertTrue((far - 23.73) * 111_000 >= 115, "the line still reaches the turning point");
    }

    @Test
    void going_somewhere_and_coming_back_much_later_is_not_a_spike() {
        List<Pt> pts = List.of(wifi(0, 0), wifi(600, 200), wifi(1200, 0));

        List<Piece> pieces = RoutePlanner.plan(pts);

        assertEquals(3, pieces.stream().mapToLong(p -> p.points().size()).sum() - (pieces.size() - 1));
    }

    @Test
    void a_coarse_estimate_whose_circle_holds_the_last_point_is_not_drawn() {
        Pt spot = wifi(0, 0);
        double lat91 = 23.73 + 91.0 / 111_000;

        assertTrue(RoutePlanner.coarseAround(spot, lat91, 90.41, 195), "91 m away, accuracy 195 m");
        assertTrue(!RoutePlanner.coarseAround(spot, lat91, 90.41, 20), "an accurate estimate is drawn");
        assertTrue(!RoutePlanner.coarseAround(spot, 23.73 + 400.0 / 111_000, 90.41, 195), "beyond its own accuracy");
        assertTrue(!RoutePlanner.coarseAround(null, lat91, 90.41, 195), "the first point of the day");
        assertTrue(!RoutePlanner.coarseAround(spot, lat91, 90.41, null));
    }

    @Test
    void a_long_track_is_cut_into_pieces_one_matching_call_can_take() {
        List<Pt> pts = new ArrayList<>();
        for (int s = 0; s <= 2000; s += 10) pts.add(gps(s, s * 2, 20));

        List<Piece> pieces = RoutePlanner.plan(pts);

        assertTrue(pieces.size() >= 3);
        assertTrue(pieces.stream().allMatch(p -> p.points().size() <= RoutePlanner.CHUNK + 1));
    }

    @Test
    void a_matched_line_that_takes_a_detour_is_rejected() throws Exception {
        List<Pt> raw = List.of(gps(0, 0, 40), gps(10, 100, 40), gps(20, 200, 40));
        var ok = new ObjectMapper().readTree("{\"code\":\"Ok\",\"matchings\":[{\"confidence\":0.9,\"geometry\":{\"coordinates\":[[90.41,23.73],[90.41,23.7318]]}}]}");
        var detour = new ObjectMapper().readTree("{\"code\":\"Ok\",\"matchings\":[{\"confidence\":0.9,\"geometry\":{\"coordinates\":[[90.41,23.73],[90.42,23.73],[90.42,23.7318],[90.41,23.7318]]}}]}");
        var unsure = new ObjectMapper().readTree("{\"code\":\"Ok\",\"matchings\":[{\"confidence\":0.05,\"geometry\":{\"coordinates\":[[90.41,23.73],[90.41,23.7318]]}}]}");

        assertTrue(RoadMatcher.parse(ok, raw).isPresent());
        assertTrue(RoadMatcher.parse(detour, raw).isEmpty());
        assertTrue(RoadMatcher.parse(unsure, raw).isEmpty());
        assertEquals("foot", RoadMatcher.profileFor(4));
        assertEquals("bike", RoadMatcher.profileFor(12));
        assertEquals("car", RoadMatcher.profileFor(45));
    }

    @Test
    void a_long_piece_is_sent_as_ten_evenly_spaced_points_keeping_both_ends() {
        List<Pt> pts = new ArrayList<>();
        for (int s = 0; s <= 790; s += 10) pts.add(gps(s, s, 20));

        List<Pt> sample = RoadMatcher.sample(pts, 10);

        assertEquals(10, sample.size());
        assertEquals(pts.get(0), sample.get(0));
        assertEquals(pts.get(pts.size() - 1), sample.get(9));
    }
}
