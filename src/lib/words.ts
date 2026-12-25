// The app now says "apartment" where it used to say "listing". Messages written by the database (notifications,
// error texts) and old notifications still say "listing", so they pass through here before people read them.
export function apartmentWords(text: string): string {
  return text
    .replace(/\b([Aa]) (listing)(?![\w])/g, (_m, a: string) => (a === "A" ? "An" : "an") + " apartment")
    .replace(/\bListings\b/g, "Apartments")
    .replace(/\bListing\b/g, "Apartment")
    .replace(/\blistings\b/g, "apartments")
    .replace(/\blisting\b/g, "apartment");
}
