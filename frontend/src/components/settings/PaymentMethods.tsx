"use client";

import { useState } from "react";
import { whatsappLink } from "@/lib/contact";
import { formatNumber } from "@/lib/format";
import { useLocale } from "@/lib/i18n";
import { usePaymentInfo } from "@/hooks/useSubscriptions";
import type { SubscriptionView } from "@/types/domain";

/**
 * Plain badges in the brands' colours, not the official logos: put the logo files from bKash and
 * Nagad here once the owner has a merchant account with them.
 */
const METHODS = [
  { id: "bKash", mark: "bKash", color: "#E2136E" },
  { id: "Nagad", mark: "নগদ", color: "#D7191F" },
] as const;
const MAX_LISTED = 5;

/**
 * How to pay the subscription bill: send the user's monthly charge (set by a super admin, V41) to
 * the bKash / Nagad number before the expiry date, then tell EyeOn on WhatsApp. There is no
 * payment gateway, so a person confirms the payment and renews the subscription.
 */
export function PaymentMethods({ subscriptions }: { subscriptions: SubscriptionView[] }) {
  const { t, locale } = useLocale();
  const info = usePaymentInfo();
  const [copied, setCopied] = useState(false);
  const due = subscriptions.filter((s) => s.isExpired || s.isExpiringSoon || s.effectiveStatus !== "ACTIVE");
  const listed = (due.length > 0 ? due : subscriptions).slice(0, MAX_LISTED).map((s) => s.deviceImei);

  const billed = subscriptions.filter((s) => s.effectiveStatus !== "CANCELLED");
  // ISO dates sort as text; the earliest one is the date to pay before.
  const first = billed.map((s) => s.nextDueAt).sort()[0];
  const ended = billed.some((s) => s.nextDueAt === first && s.isExpired);
  const firstText = first
    ? new Date(first).toLocaleDateString(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric" })
    : null;
  const total = info ? info.monthlyChargeBdt * billed.length : 0;

  const copy = () => {
    if (!info) return;
    void navigator.clipboard?.writeText(info.payNumber).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <section className="rounded-xl border border-surface-300 bg-white p-4 shadow-sm" aria-labelledby="pay-title">
      <h3 id="pay-title" className="text-[16px] font-semibold text-ink-900">{t("pay.title")}</h3>
      {info && (
        <div className="mt-3 rounded-lg border border-brand-500/30 bg-brand-50 p-3">
          <p className="text-[15px] text-ink-900">
            {t("pay.instruction").replace("{amount}", formatNumber(info.monthlyChargeBdt, locale))}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <div>
              <div className="text-[13px] text-ink-500">{t("pay.numberLabel")}</div>
              <div className="font-mono text-[22px] font-bold tracking-wide text-ink-900">{info.payNumber}</div>
            </div>
            <button type="button" className="btn-ghost px-3 text-[14px]" onClick={copy} aria-live="polite">
              {copied ? t("pay.copied") : t("pay.copy")}
            </button>
          </div>
          {billed.length > 1 && (
            <p className="mt-2 text-[15px] font-semibold text-ink-900">
              {t("pay.total")
                .replace("{n}", formatNumber(billed.length, locale))
                .replace("{total}", formatNumber(total, locale))}
            </p>
          )}
          {firstText && (
            <p className={`mt-1 text-[15px] font-semibold ${ended ? "text-alarm-red" : "text-alarm-amber"}`}>
              {t(ended ? "pay.ended" : "pay.before").replace("{date}", firstText)}
            </p>
          )}
        </div>
      )}
      <p className="mt-3 text-[14px] text-ink-700">{t("pay.after")}</p>
      <div className="mt-2 flex flex-wrap gap-3">
        {METHODS.map((m) => {
          const message =
            t("pay.message").replace("{method}", m.id) +
            (info && billed.length > 0 ? `\n৳${total}` : "") +
            (listed.length > 0 ? `\nIMEI: ${listed.join(", ")}` : "") +
            "\nTrxID: ";
          return (
            <a
              key={m.id}
              href={whatsappLink(message)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("pay.with").replace("{method}", m.id)}
              className="flex min-h-[56px] flex-1 basis-[160px] items-center gap-3 rounded-lg border border-surface-300 px-3 py-2 transition hover:bg-surface-50 sm:max-w-[240px]"
            >
              <span
                className="flex h-10 w-[68px] shrink-0 items-center justify-center rounded-md text-[16px] font-bold text-white"
                style={{ backgroundColor: m.color }}
                aria-hidden
              >
                {m.mark}
              </span>
              <span className="text-[15px] font-semibold text-ink-900">{t("pay.with").replace("{method}", m.id)}</span>
            </a>
          );
        })}
      </div>
      <p className="mt-3 text-[14px] text-ink-500">{t("pay.note")}</p>
    </section>
  );
}
