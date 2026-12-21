// When the owner's free Connect Point for a first listing ends.
// Keep in step with public.promo_cutoffs() (owner_gift_until) in the database.
export const OWNER_GIFT_END = new Date("2027-02-01T00:00:00+01:00");
export const OWNER_GIFT_LAST_DAY = "31 January 2027";
export const ownerGiftActive = () => Date.now() < OWNER_GIFT_END.getTime();
