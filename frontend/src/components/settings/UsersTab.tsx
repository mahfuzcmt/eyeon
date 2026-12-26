"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, type StringKey } from "@/lib/i18n";
import { useUsers, useOrgDevices } from "@/hooks/useUsers";
import { useSession } from "@/lib/session-context";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { extractError } from "@/lib/api";
import type { DeviceView, UserCreate, UserDetail, UserRole, UserUpdate } from "@/types/domain";

const ROLES: UserRole[] = ["ORG_ADMIN", "ORG_USER"];
/** Only a super admin may give the Super admin role (the server refuses it from anyone else). */
const SUPER_ROLES: UserRole[] = ["SUPER_ADMIN", "ORG_ADMIN", "ORG_USER"];

export function UsersTab({ canManage }: { canManage: boolean }) {
  const { t, locale } = useLocale();
  const { userId: selfId } = useSession();
  const { users, loading, error, create, update, disable, getUserDevices, setUserDevices, updateSeeAllDevices } = useUsers();
  const [editing, setEditing] = useState<UserDetail | "new" | null>(null);
  const [managingDevices, setManagingDevices] = useState<UserDetail | null>(null);

  if (loading) return <div className="text-[15px] text-ink-400">{t("common.loading")}</div>;
  if (error) return <div className="text-[15px] text-alarm-red">{error}</div>;

  const renderActions = (u: UserDetail) =>
    canManage ? (
      <div className="flex justify-end gap-2">
        {u.role === "ORG_USER" && (
          <button
            type="button"
            className="btn-ghost px-2 py-1 text-[14px]"
            onClick={() => setManagingDevices(u)}
          >
            {t("users.manageDevices")}
          </button>
        )}
        <button
          type="button"
          className="btn-ghost px-2 py-1 text-[14px]"
          onClick={() => setEditing(u)}
        >
          {t("users.edit")}
        </button>
        {u.isActive && u.id !== selfId && (
          <button
            type="button"
            className="btn-ghost px-2 py-1 text-[14px] text-alarm-red"
            onClick={async () => {
              if (!confirm(`${t("users.disable")} ${u.email}?`)) return;
              try {
                await disable(u.id);
              } catch (err) {
                alert(extractError(err).message);
              }
            }}
          >
            {t("users.disable")}
          </button>
        )}
      </div>
    ) : null;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[15px] text-ink-400">
          {t(users.length === 1 ? "users.countOne" : "users.count").replace("{n}", formatNumber(users.length, locale))}
        </div>
        {canManage && (
          <button type="button" className="btn-primary text-[15px]" onClick={() => setEditing("new")}>
            {t("users.add")}
          </button>
        )}
      </div>

      {/* Phone: one card per user */}
      <ul className="space-y-2 lg:hidden">
        {users.map((u) => {
          const roleKey = `users.role.${u.role}` as StringKey;
          const isAdminRole = u.role === "SUPER_ADMIN" || u.role === "ORG_ADMIN";
          return (
            <li key={u.id} className="space-y-1.5 rounded-lg border border-surface-300 bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium text-ink-900">{u.fullName ?? u.email}</div>
                  {u.fullName && <div className="truncate text-[14px] text-ink-700">{u.email}</div>}
                  {u.phone && <div className="text-[14px] text-ink-500">{u.phone}</div>}
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[13px] ${
                    u.isActive ? "bg-brand-500/15 text-brand-600" : "bg-ink-400/15 text-ink-500"
                  }`}
                >
                  {u.isActive ? t("users.active") : t("users.inactive")}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[14px] text-ink-700">
                <span>{t(roleKey)}</span>
                <span>
                  {t("users.devices")}: {isAdminRole || u.seeAllDevices ? t("veh.all") : formatNumber(u.assignedDeviceCount, locale)}
                </span>
                <span className="text-ink-500">
                  {t("users.lastLogin")}: {u.lastLoginAt ? formatDateTime(u.lastLoginAt, locale) : "—"}
                </span>
              </div>
              {canManage && <div className="-mx-1 flex flex-wrap [&>div]:justify-start">{renderActions(u)}</div>}
            </li>
          );
        })}
      </ul>

      <div className="hidden overflow-x-auto lg:block">
      <table className="w-full text-[15px]">
        <thead className="text-left text-[14px] uppercase text-ink-500 bg-surface-50">
          <tr>
            <th className="px-3 py-2">{t("users.email")}</th>
            <th className="px-3 py-2">{t("users.fullName")}</th>
            <th className="px-3 py-2">{t("users.role")}</th>
            <th className="px-3 py-2">{t("users.devices")}</th>
            <th className="px-3 py-2">{t("users.lastLogin")}</th>
            <th className="px-3 py-2">{t("users.status")}</th>
            <th className="px-3 py-2 text-right" />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const roleKey = `users.role.${u.role}` as StringKey;
            const isAdminRole = u.role === "SUPER_ADMIN" || u.role === "ORG_ADMIN";
            return (
              <tr key={u.id} className="border-b border-surface-200 hover:bg-surface-50 transition">
                <td className="px-3 py-2">
                  <div className="font-medium text-ink-900">{u.email}</div>
                  {u.phone && <div className="text-[14px] text-ink-500">{u.phone}</div>}
                </td>
                <td className="px-3 py-2 text-ink-900">{u.fullName ?? "—"}</td>
                <td className="px-3 py-2 text-ink-900">{t(roleKey)}</td>
                <td className="px-3 py-2">
                  {isAdminRole || u.seeAllDevices ? (
                    <span className="text-[14px] text-ink-500">{t("veh.all")}</span>
                  ) : (
                    <span className="text-ink-900">{formatNumber(u.assignedDeviceCount, locale)}</span>
                  )}
                </td>
                <td className="px-3 py-2 text-ink-700">
                  {u.lastLoginAt ? formatDateTime(u.lastLoginAt, locale) : "—"}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-[13px] ${
                      u.isActive
                        ? "bg-brand-500/15 text-brand-500"
                        : "bg-ink-400/15 text-ink-400"
                    }`}
                  >
                    {u.isActive ? t("users.active") : t("users.inactive")}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  {renderActions(u)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>

      {editing && (
        <UserDialog
          user={editing === "new" ? null : editing}
          onCancel={() => setEditing(null)}
          onCreate={async (req) => {
            await create(req);
            setEditing(null);
          }}
          onUpdate={async (id, patch) => {
            await update(id, patch);
            setEditing(null);
          }}
        />
      )}

      {managingDevices && (
        <DeviceAssignmentDialog
          user={managingDevices}
          onClose={() => setManagingDevices(null)}
          getUserDevices={getUserDevices}
          setUserDevices={setUserDevices}
          updateSeeAllDevices={updateSeeAllDevices}
        />
      )}
    </div>
  );
}

function UserDialog({
  user,
  onCancel,
  onCreate,
  onUpdate,
}: {
  user: UserDetail | null;
  onCancel: () => void;
  onCreate: (req: UserCreate) => Promise<void>;
  onUpdate: (id: string, patch: UserUpdate) => Promise<void>;
}) {
  const { t } = useLocale();
  const { userId: selfId, role: myRole } = useSession();
  const isNew = user === null;
  const roles = myRole === "SUPER_ADMIN" ? SUPER_ROLES : ROLES;
  // Your own role cannot be changed (the server refuses it), so the picker is locked for yourself.
  const isSelf = !isNew && user?.id === selfId;

  const [email, setEmail] = useState(user?.email ?? "");
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [role, setRole] = useState<UserRole>(user?.role ?? "ORG_USER");
  const [password, setPassword] = useState("");
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  // The price a customer pays: only a super admin sees or sets it (the server refuses anyone else).
  const canSetCharge = myRole === "SUPER_ADMIN";
  const [charge, setCharge] = useState(String(user?.subscriptionChargeBdt ?? 500));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEscapeKey(onCancel, !busy);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const chargeBdt = Number(charge);
      if (canSetCharge && (!/^\d{1,6}$/.test(charge.trim()) || chargeBdt > 100000)) {
        throw new Error(t("users.chargeInvalid"));
      }
      if (isNew) {
        if (password.length < 8) {
          throw new Error(t("users.passwordTooShort"));
        }
        if (!email.trim() && !phone.trim()) {
          throw new Error(t("users.emailOrPhone"));
        }
        await onCreate({
          email: email.trim() || undefined,
          fullName: fullName.trim(),
          phone: phone.trim() || undefined,
          role,
          password,
          ...(canSetCharge ? { subscriptionChargeBdt: chargeBdt } : {}),
        });
      } else {
        const patch: UserUpdate = {
          fullName: fullName.trim(),
          phone: phone.trim(),
          role,
          isActive,
        };
        if (password.trim()) patch.password = password;
        if (canSetCharge && chargeBdt !== user!.subscriptionChargeBdt) patch.subscriptionChargeBdt = chargeBdt;
        await onUpdate(user!.id, patch);
      }
    } catch (err) {
      setError(extractError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[2400] flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <form
        onSubmit={submit}
        className="max-h-[92dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-2xl border border-surface-200 bg-white p-5 shadow-xl sm:rounded-xl"
      >
        <div className="flex items-center justify-between">
          <div className="font-display text-base font-semibold text-ink-900">
            {isNew ? t("users.add") : t("users.edit")}
          </div>
          <button
            type="button"
            className="btn-icon -mr-2 text-[20px]"
            onClick={onCancel}
            aria-label={t("common.close")}
          >
            ×
          </button>
        </div>

        {/* A user without an email signs in with the mobile number; the server then sends the number here. */}
        {(isNew || email.includes("@")) && (
          <Field label={isNew ? t("users.emailOptional") : t("users.email")}>
            <input
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!isNew}
            />
          </Field>
        )}

        <Field label={t("users.fullName")}>
          <input
            type="text"
            className="input"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </Field>

        <Field label={t("users.phone")}>
          <input
            type="tel"
            className="input"
            placeholder="01XXXXXXXXX"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <p className="mt-1 text-[13px] text-ink-500">{t("users.phoneSignIn")}</p>
        </Field>

        <Field label={t("users.role")}>
          <select
            className="input"
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            disabled={isSelf}
          >
            {(roles.includes(role) ? roles : [role, ...roles]).map((r) => (
              <option key={r} value={r}>
                {t(`users.role.${r}` as StringKey)}
              </option>
            ))}
          </select>
        </Field>

        {canSetCharge && (
          <Field label={t("users.charge")}>
            <input
              type="number"
              inputMode="numeric"
              className="input"
              min={0}
              max={100000}
              step={1}
              value={charge}
              onChange={(e) => setCharge(e.target.value)}
              required
            />
            <p className="mt-1 text-[13px] text-ink-500">{t("users.chargeHint")}</p>
          </Field>
        )}

        <Field label={t("users.password")}>
          <input
            type="password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isNew ? "" : (t("users.passwordHint") as string)}
            required={isNew}
            minLength={isNew ? 8 : undefined}
          />
        </Field>

        {!isNew && (
          <label className="flex items-center gap-2 text-[15px] text-ink-900">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-brand-500"
            />
            {t("users.active")}
          </label>
        )}

        {error && <div className="text-[14px] text-alarm-red">{error}</div>}

        <div className="flex gap-2 pt-1">
          <button type="button" className="btn-ghost flex-1" onClick={onCancel}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn-primary flex-1" disabled={busy}>
            {busy ? t("common.loading") : t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-[15px]">
      <span className="mb-1 block text-[14px] uppercase tracking-wide text-ink-500">{label}</span>
      {children}
    </label>
  );
}

function DeviceAssignmentDialog({
  user,
  onClose,
  getUserDevices,
  setUserDevices,
  updateSeeAllDevices,
}: {
  user: UserDetail;
  onClose: () => void;
  getUserDevices: (userId: string) => Promise<string[]>;
  setUserDevices: (userId: string, imeis: string[]) => Promise<string[]>;
  updateSeeAllDevices: (userId: string, seeAll: boolean) => Promise<UserDetail>;
}) {
  const { t, locale } = useLocale();
  const { devices, loading: devicesLoading } = useOrgDevices();
  const [assignedImeis, setAssignedImeis] = useState<Set<string>>(new Set());
  const [seeAll, setSeeAll] = useState(user.seeAllDevices);
  const [loading, setLoading] = useState(true);
  // Save sends the whole list, so it is only allowed once the current list has really loaded:
  // saving before that (or after a failed load) removed every person from this user.
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  useEscapeKey(onClose, !saving);

  const loadAssigned = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    getUserDevices(user.id)
      .then((imeis) => {
        if (cancelled) return;
        setAssignedImeis(new Set(imeis));
        setLoaded(true);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(extractError(err).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user.id, getUserDevices]);

  useEffect(() => loadAssigned(), [loadAssigned]);

  // Filter devices based on search
  const filteredDevices = devices.filter((d) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      d.imei.toLowerCase().includes(q) ||
      (d.name?.toLowerCase().includes(q)) ||
      (d.vehiclePlate?.toLowerCase().includes(q))
    );
  });

  const toggleDevice = (imei: string) => {
    setAssignedImeis((prev) => {
      const next = new Set(prev);
      if (next.has(imei)) {
        next.delete(imei);
      } else {
        next.add(imei);
      }
      return next;
    });
  };

  // Select all / Deselect all act on the people the search currently shows.
  const selectAll = () => {
    setAssignedImeis((prev) => new Set([...prev, ...filteredDevices.map((d) => d.imei)]));
  };

  const deselectAll = () => {
    setAssignedImeis((prev) => {
      const next = new Set(prev);
      for (const d of filteredDevices) next.delete(d.imei);
      return next;
    });
  };

  const allSelected = filteredDevices.length > 0 && filteredDevices.every((d) => assignedImeis.has(d.imei));

  const handleSave = async () => {
    if (!loaded) return;
    setSaving(true);
    setError(null);
    try {
      // Update seeAllDevices if changed
      if (seeAll !== user.seeAllDevices) {
        await updateSeeAllDevices(user.id, seeAll);
      }
      // Update device assignments
      await setUserDevices(user.id, Array.from(assignedImeis));
      onClose();
    } catch (err) {
      setError(extractError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[2400] flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-surface-200 bg-white p-5 shadow-xl sm:rounded-xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="font-display text-base font-semibold text-ink-900">
              {t("users.manageDevices")}
            </div>
            <div className="text-[14px] text-ink-500">{user.email}</div>
          </div>
          <button
            type="button"
            className="btn-icon -mr-2 text-[20px]"
            onClick={onClose}
            aria-label={t("common.close")}
          >
            ×
          </button>
        </div>

        {/* See All Devices Toggle */}
        <label className="flex items-center gap-2 text-[15px] mb-4 p-3 rounded-lg bg-surface-50 border border-surface-200">
          <input
            type="checkbox"
            checked={seeAll}
            onChange={(e) => setSeeAll(e.target.checked)}
            className="h-4 w-4 accent-brand-500"
          />
          <div>
            <div className="text-ink-900">{t("users.seeAllDevices")}</div>
            <div className="text-[14px] text-ink-500">{t("users.seeAllDevicesHint")}</div>
          </div>
        </label>

        {/* Device List */}
        {!seeAll && (
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <div className="text-[14px] uppercase tracking-wide text-ink-400">
                {t("users.selectDevices")}
              </div>
              {loaded && !loading && !devicesLoading && filteredDevices.length > 0 && (
                <button
                  type="button"
                  className="text-[14px] text-brand-600 hover:text-brand-500"
                  onClick={allSelected ? deselectAll : selectAll}
                >
                  {allSelected ? t("common.deselectAll") : t("common.selectAll")}
                </button>
              )}
            </div>

            {/* Search Box */}
            {loaded && !loading && !devicesLoading && devices.length > 0 && (
              <input
                type="text"
                className="input mb-2 text-[15px]"
                placeholder={t("common.searchPlaceholder")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}

            {loading || devicesLoading ? (
              <div className="text-[15px] text-ink-400 py-4 text-center">{t("common.loading")}</div>
            ) : !loaded ? null : devices.length === 0 ? (
              <div className="text-[15px] text-ink-400 py-4 text-center">{t("fleet.noDevices")}</div>
            ) : filteredDevices.length === 0 ? (
              <div className="text-[15px] text-ink-500 py-4 text-center">{t("veh.none")}</div>
            ) : (
              <div className="max-h-60 overflow-y-auto space-y-1 border border-surface-200 rounded-lg p-2 bg-surface-50">
                {filteredDevices.map((d) => (
                  <label
                    key={d.imei}
                    className="flex items-center gap-3 p-2 rounded-lg hover:bg-white cursor-pointer transition"
                  >
                    <input
                      type="checkbox"
                      checked={assignedImeis.has(d.imei)}
                      onChange={() => toggleDevice(d.imei)}
                      className="h-4 w-4 accent-brand-500"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-ink-900 truncate">
                        {d.name || d.vehiclePlate || d.imei}
                      </div>
                      <div className="text-[14px] text-ink-500 truncate">
                        {d.vehiclePlate && <span className="mr-2">{d.vehiclePlate}</span>}
                        <span className="font-mono">{d.imei}</span>
                      </div>
                    </div>
                    <span
                      className={`text-[12px] px-1.5 py-0.5 rounded ${
                        d.status === "ONLINE"
                          ? "bg-alarm-green/20 text-alarm-green"
                          : "bg-surface-200 text-ink-500"
                      }`}
                    >
                      {t(d.status === "ONLINE" ? "fleet.online" : d.status === "OFFLINE" ? "fleet.offline" : "fleet.neverConnected")}
                    </span>
                  </label>
                ))}
              </div>
            )}
            {loaded && (
              <div className="text-[14px] text-ink-500 mt-2">
                {formatNumber(assignedImeis.size, locale)} / {formatNumber(devices.length, locale)} {t("users.deviceCount")}
              </div>
            )}
          </div>
        )}

        {loadError && !loading && (
          <div className="mb-3 rounded-lg border border-alarm-red/40 bg-alarm-red/5 p-3 text-[14px] text-alarm-red" role="alert">
            <div>{t("users.devicesLoadFailed")}</div>
            <div className="mt-0.5 text-ink-700">{loadError}</div>
            <button type="button" className="btn-ghost mt-2 px-3 text-[14px]" onClick={loadAssigned}>
              {t("common.retry")}
            </button>
          </div>
        )}

        {error && <div className="text-[14px] text-alarm-red mb-3">{error}</div>}

        <div className="flex gap-2">
          <button type="button" className="btn-ghost flex-1" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="btn-primary flex-1"
            onClick={handleSave}
            disabled={saving || !loaded}
          >
            {saving ? t("common.loading") : t("common.save")}
          </button>
        </div>
      </div>
    </div>
  );
}
