/**
 * The contact details the owner gave: the first number is for calls and WhatsApp
 * (01408-500100 since 2026-12-04); the second number and the office address were added
 * 2026-12-19. The app has the first number in mobile/src/contact.ts; keep the two in sync.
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

/** Opens the office address in Google Maps. */
export const ADDRESS_MAP_LINK = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(CONTACT.address)}`;

/** The same address as an embeddable Google map (no API key needed). */
export const ADDRESS_MAP_EMBED = `https://www.google.com/maps?q=${encodeURIComponent(CONTACT.address)}&z=16&output=embed`;

export function whatsappLink(text?: string): string {
  const base = `https://wa.me/${CONTACT.whatsappNumber}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
