// The safety note shown when two people connect: in the "accepted" emails, on the Requests page and after accepting.
// One place for the wording, so the email and the app always say the same thing.

export type MeetVariant = "seeker_to_owner" | "owner_to_seeker" | "seeker_to_seeker" | "general";

export const MEET_SAFETY_TITLE = "IMPORTANT: PLEASE READ BEFORE YOU MEET";

export function meetSafetyLines(variant: MeetVariant): string[] {
  const first: Record<MeetVariant, string> = {
    seeker_to_owner:
      "Do not go alone. For your first visit, take one or two friends or family members as witnesses, and tell someone where you are going.",
    owner_to_seeker:
      "Do not receive them alone. The first time this seeker comes to your place, have one or two friends or family members there as witnesses.",
    seeker_to_seeker:
      "Meet for the first time in a public place, in daylight, with one or two friends or family members from each side as witnesses.",
    general:
      "Seeker meeting an owner: take one or two friends or family members with you to the apartment. Owner receiving a seeker: have one or two friends or family members at your place as witnesses. Two seekers: meet in a public place, in daylight, with one or two friends from each side.",
  };
  return [
    first[variant],
    "Do this whoever you are meeting, man or woman. Never send money before you have met and seen the apartment.",
    "VerifiedRoomie only connects people. We check profile photos, but we cannot control what happens at or after a meeting, and we are not responsible for any assault, embarrassment, threat to life or loss of property. Use your discretion and wisdom.",
  ];
}
