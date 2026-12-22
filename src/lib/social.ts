// One place for every official profile and contact detail. Used by the footer, the /links card and the search-engine data.
export const SOCIAL = {
  email: "askverifiedroomie@gmail.com",
  whatsappNumber: "2349077383439", // +234 907 738 3439
  whatsappDisplay: "+234 907 738 3439",
  instagram: "verifiedroomieofficial",
  tiktok: "verifiedroomie.ng",
  facebook: "verifiedroomie.ng",
} as const;

export const WA_GENERAL_TEXT = "Hi VerifiedRoomie, I would like to know more about the app.";

export const waLink = (text: string = WA_GENERAL_TEXT) =>
  `https://wa.me/${SOCIAL.whatsappNumber}?text=${encodeURIComponent(text)}`;
export const instagramUrl = `https://www.instagram.com/${SOCIAL.instagram}/`;
export const tiktokUrl = `https://www.tiktok.com/@${SOCIAL.tiktok}`;
export const facebookUrl = `https://www.facebook.com/${SOCIAL.facebook}`;
