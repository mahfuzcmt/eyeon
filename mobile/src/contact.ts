/**
 * The contact details the owner gave: the first number is for calls and WhatsApp
 * (01408-500100 since 2026-12-04); the second number and the office address were added
 * 2026-12-19. The website has the same in frontend/src/lib/contact.ts; keep the two in sync.
 * Add an email only when the owner supplies a real one.
 */
export const CONTACT = {
  phoneDisplay: "01408-500100",
  phoneTel: "+8801408500100",
  whatsappNumber: "8801408500100",
  /** Second line, calls only. */
  phone2Display: "01408-500200",
  phone2Tel: "+8801408500200",
  /** Office address, written as the owner gave it. */
  address: "Road-03, House-50-51, 2nd floor, Jonota Housing Society, Ring Road, Adabor, Mohammodpur, Dhaka.",
};

/** Opens the office address in Google Maps (the app, or the browser without it). */
export const ADDRESS_MAP_LINK = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(CONTACT.address)}`;

export function whatsappLink(text: string): string {
  return `https://wa.me/${CONTACT.whatsappNumber}?text=${encodeURIComponent(text)}`;
}
