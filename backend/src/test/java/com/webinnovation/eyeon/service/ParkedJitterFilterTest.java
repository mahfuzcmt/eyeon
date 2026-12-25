package com.webinnovation.eyeon.service;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class ParkedJitterFilterTest {

    private static final String IMEI = "357445100734645";

    /** One fix every 10 s, as the trackers report. */
    private Instant now = Instant.parse("2026-10-26T05:00:00Z");

    private Instant tick() {
        now = now.plusSeconds(10);
        return now;
    }

    /** Consecutive fixes of the parked 2G tracker on production, 2026-10-21 20:16-20:23 Dhaka, all speed 0. */
    private static final double[][] PARKED = {
            {23.751249, 90.390711}, {23.751318, 90.390791}, {23.751300, 90.390773}, {23.751340, 90.390720},
            {23.751264, 90.390862}, {23.751353, 90.390684}, {23.751124, 90.390827}, {23.751193, 90.390800},
    };

    @Test
    void stillTrackerStaysOnOneSpot() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        Set<ParkedJitterFilter.Position> shown = new LinkedHashSet<>();
        for (int round = 0; round < 3; round++) {
            for (double[] p : PARKED) shown.add(f.apply(IMEI, p[0], p[1], 0, tick(), null).position());
        }
        assertThat(shown).hasSize(1);
    }

    @Test
    void consecutiveFastFixesMove() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        f.apply(IMEI, 23.751249, 90.390711, 0, tick(), null);
        f.apply(IMEI, 23.751318, 90.390791, 8, tick(), null);
        ParkedJitterFilter.Result moved = f.apply(IMEI, 23.751400, 90.390850, 9, tick(), null);
        assertThat(moved.position()).isEqualTo(new ParkedJitterFilter.Position(23.751400, 90.390850));
        assertThat(moved.held()).isFalse();
    }

    /** 2G-1 on a table, 2026-10-26: a single fix at a few km/h when the satellites change is noise. */
    @Test
    void singleFastFixCloseByIsHeldAsNoise() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position spot = f.apply(IMEI, PARKED[0][0], PARKED[0][1], 0, tick(), null).position();
        ParkedJitterFilter.Result spike = f.apply(IMEI, PARKED[1][0], PARKED[1][1], 12, tick(), null);
        assertThat(spike.position()).isEqualTo(spot);
        assertThat(spike.held()).isTrue();
        ParkedJitterFilter.Result after = f.apply(IMEI, PARKED[2][0], PARKED[2][1], 0, tick(), null);
        assertThat(after.position()).isEqualTo(spot);
        assertThat(after.held()).isTrue();
    }

    @Test
    void fastFixFarAwayMovesAtOnce() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        f.apply(IMEI, 23.751249, 90.390711, 0, tick(), null);
        ParkedJitterFilter.Result moved = f.apply(IMEI, 23.752249, 90.390711, 25, tick(), null);   // ~111 m north
        assertThat(moved.position()).isEqualTo(new ParkedJitterFilter.Position(23.752249, 90.390711));
        assertThat(moved.held()).isFalse();
    }

    @Test
    void stillWobbleIsReportedAsHeld() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        assertThat(f.apply(IMEI, PARKED[0][0], PARKED[0][1], 3, tick(), null).held()).isFalse();
        for (int i = 1; i < PARKED.length; i++) {
            assertThat(f.apply(IMEI, PARKED[i][0], PARKED[i][1], 4, tick(), null).held()).isTrue();
        }
    }

    @Test
    void slowFixFartherThanTheRadiusMovesOnceTheNextFixAgrees() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position before = f.apply(IMEI, 23.751204, 90.389751, 0, tick(), null).position();
        // The 143 m step when the fix came back at 20:15:35, then the next fix 10 s later.
        assertThat(f.apply(IMEI, 23.751282, 90.390587, 0, tick(), null).position()).isEqualTo(before);
        assertThat(f.apply(IMEI, 23.751300, 90.390560, 0, tick(), null).position())
                .isEqualTo(new ParkedJitterFilter.Position(23.751300, 90.390560));
    }

    @Test
    void oneStrayFixIsIgnored() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position spot = f.apply(IMEI, PARKED[0][0], PARKED[0][1], 0, tick(), null).position();
        assertThat(f.apply(IMEI, 23.751800, 90.390711, 0, tick(), null).position()).isEqualTo(spot);   // ~61 m north
        assertThat(f.apply(IMEI, PARKED[1][0], PARKED[1][1], 0, tick(), null).position()).isEqualTo(spot);
        // The stray is forgotten: a later fix on the other side does not confirm it.
        assertThat(f.apply(IMEI, 23.750700, 90.390711, 0, tick(), null).position()).isEqualTo(spot);
    }

    /**
     * 2G-1 on production, 2026-10-22 14:04 Dhaka: the GPS came back after 17 minutes without a
     * fix, and the fixes walked about 50 m north over the next minute while the speed stayed 0.
     * The old filter held the marker on the first of them until one left its 30 m circle; now it
     * follows the settling fixes.
     */
    @Test
    void firstFixesAfterTheGpsReturnsDoNotFreezeTheMarker() {
        double[][] settling = {
                {23.751316, 90.382996}, {23.751202, 90.382827}, {23.751284, 90.382809}, {23.751380, 90.382791},
                {23.751513, 90.382782}, {23.751564, 90.382693}, {23.751644, 90.382649}, {23.751742, 90.382640},
        };
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position shown = null;
        for (double[] p : settling) shown = f.apply(IMEI, p[0], p[1], 0, tick(), null).position();
        double[] last = settling[settling.length - 1];
        assertThat(ParkedJitterFilter.distanceM(shown.latitude(), shown.longitude(), last[0], last[1]))
                .isLessThan(ParkedJitterFilter.RADIUS_M);
        assertThat(ParkedJitterFilter.distanceM(shown.latitude(), shown.longitude(), settling[0][0], settling[0][1]))
                .isGreaterThan(ParkedJitterFilter.DEADBAND_M);
    }

    @Test
    void shownSpotFollowsTheClusterMedian() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        // A first fix 20 m south of where the tracker really lies, then good fixes.
        ParkedJitterFilter.Position first = f.apply(IMEI, 23.751070, 90.390750, 0, tick(), null).position();
        ParkedJitterFilter.Position shown = first;
        for (int i = 0; i < 6; i++) shown = f.apply(IMEI, 23.751250 + (i % 2) * 0.00002, 90.390750, 0, tick(), null).position();
        assertThat(shown).isNotEqualTo(first);
        assertThat(ParkedJitterFilter.distanceM(shown.latitude(), shown.longitude(), 23.751250, 90.390750))
                .isLessThan(5);
    }

    /** The PL601 on production, 2026-10-26 12:22 Dhaka: one stale fix repeated at "9 km/h" next to its Wi-Fi spot. */
    @Test
    void repeatedFastFixIsNotMovement() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position spot = f.apply(IMEI, 23.769647, 90.358580, 0, tick(), 14).position();
        for (int i = 0; i < 6; i++) {
            ParkedJitterFilter.Result r = f.apply(IMEI, 23.769590, 90.358190, 9, tick(), null);
            assertThat(r.position()).isEqualTo(spot);
            assertThat(r.held()).isTrue();
        }
    }

    /**
     * The PL601 indoors on production, 2026-10-26 12:10-12:13 Dhaka: weak GPS (6-11 satellites)
     * drifting up to 72 m at 0-6 km/h between Wi-Fi positions that stayed within 3 m.
     */
    @Test
    void wifiAnchorHoldsIndoorGpsDrift() {
        double[][] drift = {
                {23.769530, 90.358130, 2}, {23.769750, 90.358290, 2}, {23.769710, 90.358490, 2},
                {23.769690, 90.358510, 4}, {23.769620, 90.358230, 4}, {23.769580, 90.358070, 6},
                {23.769520, 90.357900, 2}, {23.769600, 90.357890, 0}, {23.769690, 90.357970, 4},
                {23.769700, 90.358090, 2}, {23.769660, 90.358170, 2},
        };
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position wifi = new ParkedJitterFilter.Position(23.769659, 90.358588);
        assertThat(f.apply(IMEI, wifi.latitude(), wifi.longitude(), 0, tick(), 16).position()).isEqualTo(wifi);
        for (double[] p : drift) {
            ParkedJitterFilter.Result r = f.apply(IMEI, p[0], p[1], (int) p[2], tick(), null);
            assertThat(r.position()).isEqualTo(wifi);
            assertThat(r.held()).isTrue();
        }
    }

    @Test
    void wifiPositionCorrectsAGpsSpotFarOff() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        f.apply(IMEI, 23.769790, 90.358010, 0, tick(), null);
        ParkedJitterFilter.Result r = f.apply(IMEI, 23.769659, 90.358588, 0, tick(), 16);
        assertThat(r.position()).isEqualTo(new ParkedJitterFilter.Position(23.769659, 90.358588));
    }

    @Test
    void walkingAwayFromTheWifiSpotIsFollowed() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        f.apply(IMEI, 23.769659, 90.358588, 0, tick(), 16);
        ParkedJitterFilter.Position shown = null;
        // 15 m per fix north at speed 0 (these trackers report 0 at walking pace).
        for (int i = 1; i <= 16; i++) shown = f.apply(IMEI, 23.769659 + i * 0.000135, 90.358588, 0, tick(), null).position();
        assertThat(ParkedJitterFilter.distanceM(shown.latitude(), shown.longitude(), 23.769659 + 16 * 0.000135, 90.358588))
                .isLessThan(ParkedJitterFilter.AGREE_M);
    }

    /** The PL601 on production, 2026-10-26 11:51-11:53 Dhaka: 280 m away for 100 s at speed 0. */
    @Test
    void sudden300mJumpAtSpeedZeroIsHeldUntilItPersists() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position spot = f.apply(IMEI, 23.769800, 90.358530, 0, tick(), null).position();
        for (int i = 0; i < 10; i++) {
            assertThat(f.apply(IMEI, 23.772340, 90.358530 + (i % 2) * 0.00002, 0, tick(), null).position()).isEqualTo(spot);
        }
        // Still there after the hold time: it is believed.
        for (int i = 0; i < 9; i++) f.apply(IMEI, 23.772340, 90.358530, 0, tick(), null);
        assertThat(f.apply(IMEI, 23.772340, 90.358530, 0, tick(), null).position())
                .isEqualTo(new ParkedJitterFilter.Position(23.772340, 90.358530));
    }

    /** A gap too short to count as silence: the far fix still needs the next one, but not the jump hold. */
    @Test
    void reappearingFarAwayAfterAShortGapMovesOnceTheNextFixAgrees() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position spot = f.apply(IMEI, 23.769800, 90.358530, 0, tick(), null).position();
        now = now.plusSeconds(600);
        assertThat(f.apply(IMEI, 23.780000, 90.358530, 0, tick(), null).position()).isEqualTo(spot);
        assertThat(f.apply(IMEI, 23.780050, 90.358530, 0, tick(), null).position())
                .isEqualTo(new ParkedJitterFilter.Position(23.780050, 90.358530));
    }

    /**
     * The HongMi watch on production, 2026-11-13: a Wi-Fi position at 15:40:40 Dhaka, then nothing
     * until one GPS fix (14 satellites, speed 0) at 18:34:58, 3.5 km away. No second fix followed,
     * and the marker stayed at the old place.
     */
    @Test
    void theOnlyFixAfterALongSilenceIsShown() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        now = Instant.parse("2026-11-13T09:40:40Z");
        f.apply(IMEI, 23.7321259, 90.4201541, 0, now, 13);
        ParkedJitterFilter.Result r = f.apply(IMEI, 23.750341, 90.391866, 0, Instant.parse("2026-11-13T12:34:58Z"), null);
        assertThat(r.position()).isEqualTo(new ParkedJitterFilter.Position(23.750341, 90.391866));
        assertThat(r.held()).isFalse();
    }

    /** After that first fix the usual rules apply again: wobble around it is held, a stray is ignored. */
    @Test
    void afterTheFirstFixFollowingASilenceTheFilterWorksAsBefore() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        f.apply(IMEI, 23.769800, 90.358530, 0, tick(), null);
        now = now.plusSeconds(ParkedJitterFilter.SILENCE_S);
        ParkedJitterFilter.Position spot = f.apply(IMEI, PARKED[0][0], PARKED[0][1], 0, tick(), null).position();
        assertThat(spot).isEqualTo(new ParkedJitterFilter.Position(PARKED[0][0], PARKED[0][1]));
        assertThat(f.apply(IMEI, PARKED[1][0], PARKED[1][1], 0, tick(), null).held()).isTrue();
        assertThat(f.apply(IMEI, 23.751800, 90.390711, 0, tick(), null).position()).isEqualTo(spot);   // one stray, ~61 m
    }

    /** A replayed backlog carries old times: an earlier-stamped fix is not "after a silence". */
    @Test
    void anOlderStampedFixDoesNotCountAsSilence() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position spot = f.apply(IMEI, 23.769800, 90.358530, 0, tick(), null).position();
        assertThat(f.apply(IMEI, 23.780000, 90.358530, 0, now.minusSeconds(7200), null).position()).isEqualTo(spot);
    }

    /** The PL601 on production, 2026-10-26 13:05 Dhaka: indoor drift 90 m out and back at 6, 6, 13 km/h. */
    @Test
    void fastDriftNearTheWifiSpotIsHeld() {
        double[][] drift = {
                {23.769720, 90.358170, 0}, {23.769740, 90.358200, 2}, {23.769810, 90.358190, 6},
                {23.769870, 90.358040, 6}, {23.769960, 90.357690, 13}, {23.769930, 90.357680, 4},
                {23.769860, 90.358040, 0}, {23.769840, 90.358250, 0},
        };
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position wifi = f.apply(IMEI, 23.769647, 90.358580, 0, tick(), 14).position();
        for (double[] p : drift) {
            ParkedJitterFilter.Result r = f.apply(IMEI, p[0], p[1], (int) p[2], tick(), null);
            assertThat(r.position()).isEqualTo(wifi);
            assertThat(r.held()).isTrue();
        }
    }

    @Test
    void drivingAwayFromTheWifiSpotIsFollowedOncePastTheAnchor() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        f.apply(IMEI, 23.769647, 90.358580, 0, tick(), 14);
        // 55 m per fix north at 20 km/h.
        ParkedJitterFilter.Position shown = null;
        for (int i = 1; i <= 4; i++) shown = f.apply(IMEI, 23.769647 + i * 0.000495, 90.358580, 20, tick(), null).position();
        assertThat(shown).isEqualTo(new ParkedJitterFilter.Position(23.769647 + 4 * 0.000495, 90.358580));
    }

    /** The PL601 on 2026-10-22 17:32 Dhaka: a 117 km/h spike 270 m out, then fixes back near the Wi-Fi spot. */
    @Test
    void spikeAwayFromTheWifiSpotIsUndone() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position wifi = f.apply(IMEI, 23.769647, 90.358580, 0, tick(), 14).position();
        f.apply(IMEI, 23.772080, 90.358580, 117, tick(), null);
        assertThat(f.apply(IMEI, 23.769900, 90.358580, 7, tick(), null).position()).isEqualTo(wifi);
    }

    /** Client feedback 2026-11-06: the direction arrow pointed backwards. A walk south-west reports ~224 degrees. */
    @Test
    void walkCourseFollowsTheWayTheWalkGoes() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        for (double[] p : PARKED) f.apply(IMEI, p[0], p[1], 0, tick(), null);
        double lat0 = PARKED[PARKED.length - 1][0], lng0 = PARKED[PARKED.length - 1][1];
        int course = -1;
        for (int i = 1; i <= 12; i++) {
            double[] p = walkPoint(lat0, lng0, -i);
            ParkedJitterFilter.Result r = f.apply(IMEI, p[0], p[1], 0, tick(), null);
            if (r.walkKmh() > 0) course = r.walkCourse();
        }
        assertThat(course).isBetween(215, 235);
    }

    /** About 13 m per fix (1.3 m/s, one fix per 10 s) north-east, at speed 0 as these trackers report a walk. */
    private static double[] walkPoint(double lat0, double lng0, int i) {
        return new double[] {lat0 + i * 0.000085, lng0 + i * 0.000090};
    }

    /** Client feedback 2026-11-06: walking, the marker moved in jumps every 30-40 s. Now it follows every fix. */
    @Test
    void walkingIsFollowedFixByFix() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        for (double[] p : PARKED) f.apply(IMEI, p[0], p[1], 0, tick(), null);
        double lat0 = PARKED[PARKED.length - 1][0], lng0 = PARKED[PARKED.length - 1][1];
        int followedFrom = -1;
        for (int i = 1; i <= 12; i++) {
            double[] p = walkPoint(lat0, lng0, i);
            ParkedJitterFilter.Result r = f.apply(IMEI, p[0], p[1], 0, tick(), null);
            if (r.position().equals(new ParkedJitterFilter.Position(p[0], p[1]))) {
                if (followedFrom < 0) followedFrom = i;
                assertThat(r.held()).isFalse();
                // About 13 m per 10 s is 4-5 km/h: shown as moving although the tracker reported 0.
                assertThat(r.walkKmh()).isBetween(4, 6);
                // Heading arrow: the walk goes north-east (~44 degrees); the tracker's own course is stale.
                assertThat(r.walkCourse()).isBetween(35, 55);
            } else {
                assertThat(followedFrom).as("lost the walk at fix %d", i).isLessThan(0);
            }
        }
        // Recognised within the first few fixes (about 30-40 s), then every fix is shown.
        assertThat(followedFrom).isBetween(1, 4);
    }

    @Test
    void walkingAwayFromTheWifiSpotIsShownSoonerThanTheAnchorRadius() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        ParkedJitterFilter.Position wifi = f.apply(IMEI, 23.769659, 90.358588, 0, tick(), 16).position();
        int followedAt = -1;
        for (int i = 1; i <= 12 && followedAt < 0; i++) {
            double[] p = walkPoint(23.769659, 90.358588, i);
            ParkedJitterFilter.Result r = f.apply(IMEI, p[0], p[1], 0, tick(), null);
            if (!r.position().equals(wifi)) followedAt = i;
        }
        double[] p = walkPoint(23.769659, 90.358588, followedAt);
        double out = ParkedJitterFilter.distanceM(23.769659, 90.358588, p[0], p[1]);
        assertThat(out).isGreaterThan(ParkedJitterFilter.WALK_ANCHOR_M).isLessThan(ParkedJitterFilter.ANCHOR_RADIUS_M);
    }

    @Test
    void walkThatTurnsBackIsNotAWalk() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        f.apply(IMEI, PARKED[0][0], PARKED[0][1], 0, tick(), null);
        // 15 m out, 15 m out, back 15 m, out again: never three steps in a row away from the start.
        double[][] zigzag = {
                {23.751384, 90.390711}, {23.751519, 90.390711}, {23.751384, 90.390711}, {23.751519, 90.390711},
                {23.751384, 90.390711}, {23.751519, 90.390711},
        };
        for (double[] p : zigzag) {
            ParkedJitterFilter.Result r = f.apply(IMEI, p[0], p[1], 0, tick(), null);
            assertThat(r.held()).isTrue();
            assertThat(r.walkKmh()).isZero();
        }
    }

    /**
     * Watch 1378748302 on production, 2026-12-24 19:20-20:20 Dhaka, not carried anywhere: the Wi-Fi
     * answers as logged, {seconds after 13:20:03Z, latitude, longitude, claimed accuracy in metres}.
     */
    private static final double[][] STILL_WATCH = {
            {0, 23.7510361, 90.3905123, 14}, {48, 23.751046, 90.3906195, 20}, {99, 23.7510581, 90.3904229, 16},
            {147, 23.7510414, 90.3904697, 20}, {200, 23.751054, 90.390514, 15}, {247, 23.75105, 90.3905042, 20},
            {302, 23.7510208, 90.3907295, 15}, {347, 23.7510156, 90.3907553, 20}, {401, 23.7508196, 90.390927, 16},
            {447, 23.7508208, 90.3909151, 20}, {500, 23.7508102, 90.3909321, 15}, {600, 23.7508317, 90.3909136, 15},
            {648, 23.7509016, 90.3908064, 18}, {702, 23.7509027, 90.3907896, 14}, {748, 23.7509105, 90.3907426, 15},
            {800, 23.7508442, 90.3906083, 14}, {848, 23.7508265, 90.3906584, 16}, {896, 23.7509613, 90.3903613, 12},
            {950, 23.7509389, 90.3901117, 20}, {1001, 23.7508349, 90.3905377, 14}, {1049, 23.7508432, 90.3905399, 16},
            {1148, 23.7508658, 90.3905153, 13}, {1201, 23.7508258, 90.3906714, 14}, {1248, 23.7508175, 90.390737, 22},
            {1300, 23.7509717, 90.3903917, 16}, {1348, 23.7510181, 90.3904658, 27}, {1401, 23.750882, 90.3902976, 20},
            {1448, 23.750867, 90.3902666, 20},
            // 19:45-19:52 Dhaka, the minutes reported as "showing moving": 39 m east, then 55 m west.
            {1501, 23.7507971, 90.3906521, 17}, {1549, 23.7507873, 90.3907826, 21}, {1598, 23.7508091, 90.3908462, 15},
            {1701, 23.7507855, 90.3903047, 20}, {1749, 23.7507997, 90.3902836, 15}, {1803, 23.7510144, 90.3901928, 20},
            {1848, 23.7510031, 90.3902819, 20}, {1902, 23.7508699, 90.3905191, 20},
            {2002, 23.751419, 90.3904384, 20}, {2049, 23.7514201, 90.3904232, 16}, {2151, 23.7513307, 90.3902757, 15},
            {2202, 23.7514004, 90.3902785, 30}, {2249, 23.7513421, 90.3902003, 14}, {2301, 23.7516354, 90.3904411, 20},
            {2402, 23.7513803, 90.3907063, 33}, {2450, 23.7514681, 90.3906907, 14}, {2502, 23.7514692, 90.3906865, 13},
            {2549, 23.751473, 90.390685, 15}, {2603, 23.7513204, 90.390218, 20}, {2650, 23.7513015, 90.3902978, 20},
            {2702, 23.7513172, 90.3902342, 16}, {2750, 23.7513287, 90.3902766, 15}, {2803, 23.7514555, 90.3906986, 13},
            {2850, 23.7514656, 90.3906873, 12}, {2899, 23.7513908, 90.3906452, 21}, {2952, 23.7512046, 90.3909795, 60},
            {3003, 23.7511816, 90.3909492, 18}, {3050, 23.7511866, 90.3910022, 15}, {3101, 23.751169, 90.3909544, 20},
            {3150, 23.7511777, 90.3910355, 20}, {3204, 23.7511778, 90.3910288, 17}, {3250, 23.7511826, 90.3910295, 20},
            {3304, 23.7511811, 90.3910418, 14}, {3351, 23.7511865, 90.3910428, 13}, {3403, 23.751138, 90.3910435, 22},
            {3450, 23.751181, 90.3910301, 15}, {3504, 23.7511753, 90.3910357, 20}, {3551, 23.7511899, 90.390945, 15},
            {3603, 23.7513112, 90.3908091, 17}, {3651, 23.751323, 90.3907892, 15},
    };

    /** How often the marker moved more than {@code minM} over a run of positions. */
    private static int markerMoves(ParkedJitterFilter f, double[][] run, int from, int to, double minM) {
        Instant start = Instant.parse("2026-12-24T13:20:03Z");
        ParkedJitterFilter.Position last = null;
        int moves = 0;
        for (int i = 0; i < to; i++) {
            double[] p = run[i];
            ParkedJitterFilter.Position shown = f.apply(IMEI, p[1], p[2], 0, start.plusSeconds((long) p[0]), (int) p[3]).position();
            if (i > from && last != null
                    && ParkedJitterFilter.distanceM(last.latitude(), last.longitude(), shown.latitude(), shown.longitude()) > minM) moves++;
            last = shown;
        }
        return moves;
    }

    @Test
    void aStillWatchLocatedByWifiIsNotMovedByEveryAnswer() {
        // The reported minutes (answers 28-35): the marker stays where it was and reads as still.
        ParkedJitterFilter f = new ParkedJitterFilter();
        Instant start = Instant.parse("2026-12-24T13:20:03Z");
        ParkedJitterFilter.Position before = null;
        for (int i = 0; i < 36; i++) {
            double[] p = STILL_WATCH[i];
            ParkedJitterFilter.Result r = f.apply(IMEI, p[1], p[2], 0, start.plusSeconds((long) p[0]), (int) p[3]);
            if (i == 27) before = r.position();
            if (i > 27) {
                assertThat(ParkedJitterFilter.distanceM(before.latitude(), before.longitude(),
                        r.position().latitude(), r.position().longitude())).as("answer %d", i).isLessThan(15);
                assertThat(r.held()).as("answer %d", i).isTrue();
            }
        }
        // The whole hour: 11 of the 67 steps between answers are longer than 30 m (up to 62 m).
        assertThat(markerMoves(new ParkedJitterFilter(), STILL_WATCH, 0, STILL_WATCH.length, 30)).isLessThanOrEqualTo(3);
    }

    /** Leaving on foot with only Wi-Fi positions, 65 m per report: held for one report, then followed. */
    @Test
    void walkingAwayOnWifiAloneIsFollowedAfterOneReport() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        Instant t = Instant.parse("2026-12-24T13:00:00Z");
        ParkedJitterFilter.Position home = null;
        for (int i = 0; i < 4; i++) home = f.apply(IMEI, 23.7510 + i * 0.00002, 90.3905, 0, t.plusSeconds(i * 50L), 15).position();
        double step = 0.000585; // 65 m north
        ParkedJitterFilter.Result first = f.apply(IMEI, 23.7510 + step, 90.3905, 0, t.plusSeconds(200), 15);
        assertThat(first.position()).isEqualTo(home);
        for (int i = 2; i <= 5; i++) {
            ParkedJitterFilter.Result r = f.apply(IMEI, 23.7510 + i * step, 90.3905, 0, t.plusSeconds(150 + i * 50L), 15);
            assertThat(r.position()).as("report %d", i).isEqualTo(new ParkedJitterFilter.Position(23.7510 + i * step, 90.3905));
            assertThat(r.held()).isFalse();
        }
    }

    /** Moving 50 m (another building of the same school) and staying: shown once five answers agree. */
    @Test
    void settlingAShortWayOffOnWifiMovesTheMarkerOnceTheAnswersAgree() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        Instant t = Instant.parse("2026-12-24T13:00:00Z");
        ParkedJitterFilter.Position old = null;
        for (int i = 0; i < 4; i++) old = f.apply(IMEI, 23.7510, 90.3905, 0, t.plusSeconds(i * 50L), 15).position();
        ParkedJitterFilter.Result r = null;
        for (int i = 0; i < ParkedJitterFilter.WIFI_MOVE_COUNT; i++) {
            if (r != null) assertThat(r.position()).isEqualTo(old);
            r = f.apply(IMEI, 23.75145 + i * 0.00001, 90.3905, 0, t.plusSeconds(200 + i * 50L), 15);
        }
        assertThat(ParkedJitterFilter.distanceM(r.position().latitude(), r.position().longitude(), 23.75147, 90.3905)).isLessThan(5);
        assertThat(r.held()).isFalse();
    }

    /** A Wi-Fi answer far from the settled spot is still shown at once. */
    @Test
    void aWifiPositionFarFromTheSettledSpotMovesAtOnce() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        Instant t = Instant.parse("2026-12-24T13:00:00Z");
        for (int i = 0; i < 4; i++) f.apply(IMEI, 23.7510, 90.3905, 0, t.plusSeconds(i * 50L), 15);
        ParkedJitterFilter.Result r = f.apply(IMEI, 23.7520, 90.3905, 0, t.plusSeconds(200), 15);
        assertThat(r.position()).isEqualTo(new ParkedJitterFilter.Position(23.7520, 90.3905));
    }

    @Test
    void trackersAreIndependent() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        f.apply(IMEI, 23.751249, 90.390711, 0, tick(), null).position();
        ParkedJitterFilter.Position other = f.apply("357445100734769", 23.751340, 90.390702, 0, tick(), null).position();
        assertThat(other).isEqualTo(new ParkedJitterFilter.Position(23.751340, 90.390702));
    }

    /**
     * Watch 1378748302 on production, 2026-12-25 19:37-19:53 Dhaka, not moved since 15:30:
     * {seconds, lat, lng, speed, Wi-Fi accuracy or -1 for a GPS fix}. The "195 m" answers are one
     * fixed point 91 m from where the watch lay.
     */
    private static final double[][] COARSE_WIFI = {
            {0, 23.732155, 90.420201, 0, 20}, {47, 23.732129, 90.420208, 0, 15}, {101, 23.732813, 90.420744, 0, 195},
            {149, 23.732155, 90.420200, 0, 12}, {202, 23.732155, 90.420200, 0, 12}, {249, 23.731923, 90.419572, 3, -1},
            {302, 23.732155, 90.420200, 0, 12}, {349, 23.732403, 90.420915, 7, -1}, {403, 23.732155, 90.420200, 0, 12},
            {450, 23.732084, 90.420061, 2, -1}, {502, 23.732155, 90.420200, 0, 12}, {549, 23.732238, 90.420796, 11, -1},
            {603, 23.732155, 90.420200, 0, 12}, {650, 23.732813, 90.420744, 0, 195}, {704, 23.732813, 90.420744, 0, 195},
            {750, 23.732056, 90.420234, 2, -1}, {803, 23.732813, 90.420744, 0, 195}, {851, 23.732813, 90.420744, 0, 195},
            {904, 23.732163, 90.420197, 0, 20}, {951, 23.732163, 90.420197, 0, 20},
    };

    @Test
    void coarseWifiAnswersAroundAStillWatchDoNotMoveIt() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        Instant start = Instant.parse("2026-12-25T13:37:25Z");
        for (double[] p : COARSE_WIFI) {
            ParkedJitterFilter.Result r = f.apply(IMEI, p[1], p[2], (int) p[3], start.plusSeconds((long) p[0]),
                    p[4] < 0 ? null : (int) p[4]);
            assertThat(ParkedJitterFilter.distanceM(23.732155, 90.420201, r.position().latitude(), r.position().longitude()))
                    .as("at %d s", (long) p[0]).isLessThan(15);
            if (p[0] > 0) assertThat(r.held()).as("at %d s", (long) p[0]).isTrue();
        }
    }

    /** Coarse answers that put the tracker beyond their own accuracy from the last accurate one still move it. */
    @Test
    void coarseWifiFarFromTheLastAccurateAnswerStillMovesTheMarker() {
        ParkedJitterFilter f = new ParkedJitterFilter();
        Instant t = Instant.parse("2026-12-25T13:00:00Z");
        for (int i = 0; i < 4; i++) f.apply(IMEI, 23.7510, 90.3905, 0, t.plusSeconds(i * 50L), 15);
        // 330 m north, "accuracy 150 m": a jump, so believed once it has been repeated for JUMP_HOLD_S.
        ParkedJitterFilter.Result r = null;
        for (int i = 0; i < 5; i++) r = f.apply(IMEI, 23.7540, 90.3905, 0, t.plusSeconds(200 + i * 50L), 150);
        assertThat(r.position()).isEqualTo(new ParkedJitterFilter.Position(23.7540, 90.3905));
        assertThat(r.held()).isFalse();
    }
}
