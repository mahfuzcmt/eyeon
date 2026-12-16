/**
 * The contact number the owner gave, for calls and WhatsApp (01408-500100 since 2026-12-04). The
 * website has the same in frontend/src/lib/contact.ts; keep the two in sync. Add an email or
 * address only when the owner supplies a real one.
 */
export const CONTACT = {
  phoneDisplay: "01408-500100",
  phoneTel: "+8801408500100",
  whatsappNumber: "8801408500100",
};

export function whatsappLink(text: string): string {
  return `https://wa.me/${CONTACT.whatsappNumber}?text=${encodeURIComponent(text)}`;
}
