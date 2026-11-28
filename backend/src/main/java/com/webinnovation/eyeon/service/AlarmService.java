package com.webinnovation.eyeon.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.webinnovation.eyeon.config.RedisConfig;
import com.webinnovation.eyeon.domain.Alarm;
import com.webinnovation.eyeon.domain.Device;
import com.webinnovation.eyeon.dto.AlarmDtos.AlarmOverview;
import com.webinnovation.eyeon.dto.AlarmDtos.AlarmOverviewRow;
import com.webinnovation.eyeon.repository.DeviceRepository;
import com.webinnovation.eyeon.domain.enums.AlarmSeverity;
import com.webinnovation.eyeon.domain.enums.AlarmType;
import com.webinnovation.eyeon.exception.NotFoundException;
import com.webinnovation.eyeon.repository.AlarmRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * Persists alarms and broadcasts them via Redis pub/sub. The Redis listener
 * ({@link com.webinnovation.eyeon.ws.AlarmFanout}) routes each event to
 * {@code /topic/org/{orgId}/alarms} so only that tenant's STOMP subscribers
 * receive it (CLAUDE.md §7.5).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class AlarmService {

    private final AlarmRepository repo;
    private final StringRedisTemplate redis;
    private final ObjectMapper objectMapper;
    private final AlarmSmsService alarmSmsService;
    private final PushService pushService;
    private final DeviceRepository deviceRepo;

    /** INFO alarms a carer still wants on their phone: arrivals, departures, back in the safe area. */
    private static boolean isPlaceEvent(AlarmType type) {
        return type == AlarmType.PLACE_ARRIVED || type == AlarmType.PLACE_LEFT || type == AlarmType.GEOFENCE_ENTER
                || type == AlarmType.CHARGE_REMINDER
                || type == AlarmType.ARRIVED_ON_TIME || type == AlarmType.LEFT_ON_TIME
                || type == AlarmType.ARRIVED_LATE || type == AlarmType.LEFT_LATE
                || type == AlarmType.BACK_ON_ROUTE
                // a parent may set a route's alerts to INFO; they still asked to be told
                || isRouteAlert(type);
    }

    /** Alerts of a drawn route: their severity is the parent's choice of how loud, not a call for a text. */
    private static boolean isRouteAlert(AlarmType type) {
        return type == AlarmType.ROUTE_DEVIATION || type == AlarmType.ROUTE_NOT_TAKEN
                || type == AlarmType.ROUTE_STOPPED;
    }

    public static final Set<String> PROCESS_RESULTS = Set.of("HANDLED", "FALSE_ALARM", "NO_ACTION");

    public Alarm raise(UUID orgId, String imei, AlarmType type, AlarmSeverity severity,
                       Instant ts, Double lat, Double lng, Map<String, Object> metadata) {
        UUID id = repo.insert(orgId, imei, type.name(), severity.name(), ts, lat, lng, metadata);
        Alarm a = repo.findByOrgAndId(orgId, id)
                .orElseThrow(() -> new IllegalStateException("Alarm vanished after insert: " + id));
        publish(a);
        if (severity == AlarmSeverity.CRITICAL && !isRouteAlert(type)) {
            // SOS and the like also go out by SMS: a push needs mobile data, a text does not.
            alarmSmsService.sendCriticalAlarmSms(a);
        }
        if (severity != AlarmSeverity.INFO || isPlaceEvent(type)) {
            // WARNING/CRITICAL only — pushing every ACC_ON/OFF would spam owners. Reaching or
            // leaving a trusted place and coming back inside a boundary are INFO too, but they
            // are the messages carers signed up for.
            pushService.sendAlarmPush(a);
        }
        return a;
    }

    public Alarm getOrThrow(UUID orgId, UUID id) {
        return repo.findByOrgAndId(orgId, id)
                .orElseThrow(() -> new NotFoundException("Alarm not found: " + id));
    }

    public List<Alarm> listForOrg(UUID orgId, Boolean onlyUnacked, int limit, int offset) {
        return repo.listForOrg(orgId, onlyUnacked, clamp(limit, 1, 500), Math.max(0, offset));
    }

    public List<Alarm> listForOrg(UUID orgId, AlarmRepository.AlarmFilter filter, int limit, int offset) {
        return repo.listForOrg(orgId, filter, clamp(limit, 1, 500), Math.max(0, offset));
    }

    public List<Alarm> listForDevice(UUID orgId, String imei, int limit, int offset, UUID viewer) {
        return repo.listForDevice(orgId, imei, clamp(limit, 1, 500), Math.max(0, offset), viewer);
    }

    public List<Alarm> listForRange(UUID orgId, Instant from, Instant to) {
        return repo.findInRange(orgId, from, to);
    }

    public boolean acknowledge(UUID orgId, UUID alarmId, UUID userId) {
        return repo.acknowledge(orgId, alarmId, userId);
    }

    public boolean acknowledge(UUID orgId, UUID alarmId, UUID userId, String result, String notes) {
        return repo.acknowledge(orgId, alarmId, userId, result, notes);
    }

    /**
     * Per-vehicle alarm counts by type for a period. Every org device appears
     * (zero rows included) so the report doubles as a "quiet vehicles" check,
     * mirroring ADL's Alarm Overview.
     */
    /**
     * @param visible IMEIs the caller may see; null = unrestricted.
     * @param viewer  applies the geofence-owner rule; null = none.
     */
    public AlarmOverview overview(UUID orgId, Instant from, Instant to, Set<String> visible, UUID viewer) {
        List<AlarmRepository.TypeCount> counts = repo.countByDeviceAndType(orgId, from, to, visible, viewer);
        Map<String, Map<String, Integer>> byImei = new TreeMap<>();
        TreeSet<String> types = new TreeSet<>();
        for (var c : counts) {
            byImei.computeIfAbsent(c.imei(), k -> new TreeMap<>()).merge(c.type(), c.count(), Integer::sum);
            types.add(c.type());
        }
        List<AlarmOverviewRow> rows = new ArrayList<>();
        for (Device d : deviceRepo.listForOrg(orgId)) {
            if (!DeviceAccessService.canSee(visible, d.imei())) continue;
            Map<String, Integer> m = byImei.getOrDefault(d.imei(), Map.of());
            int total = m.values().stream().mapToInt(Integer::intValue).sum();
            rows.add(new AlarmOverviewRow(d.imei(), d.name(), d.vehiclePlate(), m, total));
            byImei.remove(d.imei());
        }
        // Alarms for devices no longer in the org (deleted / moved) still count —
        // for unrestricted callers; a restricted user has no claim to them.
        for (var e : visible == null ? byImei.entrySet() : Set.<Map.Entry<String, Map<String, Integer>>>of()) {
            int total = e.getValue().values().stream().mapToInt(Integer::intValue).sum();
            rows.add(new AlarmOverviewRow(e.getKey(), null, null, e.getValue(), total));
        }
        rows.sort(Comparator.comparingInt(AlarmOverviewRow::total).reversed()
                .thenComparing(r -> r.name() == null ? r.imei() : r.name()));
        return new AlarmOverview(new ArrayList<>(types), rows);
    }

    private void publish(Alarm a) {
        try {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", a.id().toString());
            m.put("orgId", a.orgId().toString());
            m.put("imei", a.deviceImei());
            m.put("type", a.type());
            m.put("severity", a.severity());
            m.put("ts", a.ts().toString());
            m.put("latitude", a.latitude());
            m.put("longitude", a.longitude());
            m.put("metadata", a.metadata());
            redis.convertAndSend(RedisConfig.ALARM_EVENTS_CHANNEL, objectMapper.writeValueAsString(m));
        } catch (Exception e) {
            log.warn("Alarm publish failed for id={}: {}", a.id(), e.getMessage());
        }
    }

    private static int clamp(int v, int lo, int hi) {
        return Math.min(Math.max(v, lo), hi);
    }
}
