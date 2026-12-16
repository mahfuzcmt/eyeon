/**
 * The contact number the owner gave, for calls and WhatsApp (01408-500100 since 2026-12-04).
 * The app has the same in mobile/src/contact.ts; keep the two in sync.
 */
export const CONTACT = {
  phoneDisplay: "01408-500100",
  phoneTel: "+8801408500100",
  whatsappNumber: "8801408500100",
};

export function whatsappLink(text?: string): string {
  const base = `https://wa.me/${CONTACT.whatsappNumber}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
