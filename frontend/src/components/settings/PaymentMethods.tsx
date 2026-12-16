"use client";

import { whatsappLink } from "@/lib/contact";
import { useLocale } from "@/lib/i18n";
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
 * "Pay with bKash / Nagad". There is no payment gateway yet, so a button opens WhatsApp to EyeOn
 * with the trackers to renew, and a person confirms the payment. When the gateway exists, only
 * the link changes.
 */
export function PaymentMethods({ subscriptions }: { subscriptions: SubscriptionView[] }) {
  const { t } = useLocale();
  const due = subscriptions.filter((s) => s.isExpired || s.isExpiringSoon || s.effectiveStatus !== "ACTIVE");
  const listed = (due.length > 0 ? due : subscriptions).slice(0, MAX_LISTED).map((s) => s.deviceImei);

  return (
    <section className="rounded-xl border border-surface-300 bg-white p-4 shadow-sm" aria-labelledby="pay-title">
      <h3 id="pay-title" className="text-[16px] font-semibold text-ink-900">{t("pay.title")}</h3>
      <div className="mt-3 flex flex-wrap gap-3">
        {METHODS.map((m) => {
          const message =
            t("pay.message").replace("{method}", m.id) + (listed.length > 0 ? `\nIMEI: ${listed.join(", ")}` : "");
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
