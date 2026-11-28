-- ============================================================
-- V39__route_stops_and_alternatives.sql
--
-- Two more things a usual route can do (2026-11-28):
--
-- stop_minutes: "stopped on the way". When the person has set off on the route and then stays
--   within 80 m of one spot for this many minutes, ROUTE_STOPPED is raised. NULL = not watched.
-- alt_paths: other roads that are just as good for the same trip, [{"waypoints": [...],
--   "path": [...]}] (points as {lat,lng}, like waypoints / path). Being on any of them is being
--   on the route. '[]' = only the main line.
--
-- Rollback:
--   ALTER TABLE place_routes DROP COLUMN stop_minutes, DROP COLUMN alt_paths;
-- ============================================================

ALTER TABLE place_routes
    ADD COLUMN stop_minutes SMALLINT CHECK (stop_minutes BETWEEN 5 AND 60),
    ADD COLUMN alt_paths    JSONB NOT NULL DEFAULT '[]'::jsonb;
