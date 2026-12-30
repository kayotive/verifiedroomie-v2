export type AdminUser = {
  id: string;
  name: string | null;
  email: string | null;
  photo: string | null;
  user_type: "owner" | "seeker" | "agent";
  gender: string | null;
  birth_year: number | null;
  occupation: string | null;
  religion: string | null;
  smoking: string | null;
  bio: string | null;
  pref: string | null;
  looking_state: string | null;
  looking_area: string | null;
  id_verified: boolean;
  phone_verified: boolean;
  photo_status: string | null;
  is_suspended: boolean;
  is_paused: boolean;
  is_admin: boolean;
  emails_stopped?: boolean;
  points: number;
  joined_at: string;
  last_active_at: string | null;
  listing: {
    id: string;
    area: string | null;
    apartment_type: string | null;
    amount: number | null;
    status: string;
    apartment_verified: boolean;
    created_at: string;
    cover: string | null;
    owner_photo: string | null;
    photos: number;
    live_photos: number;
  } | null;
  apartments: number;
  apartments_live: number;
};

export const GENDER: Record<string, string> = { male: "Male", female: "Female", other: "Other" };
export const OCCUPATION: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};
export const SMOKING: Record<string, string> = { non_smoker: "Non-smoker", smoker: "Smoker" };
export const PREF: Record<string, string> = { male: "Male roomie", female: "Female roomie", any: "Any gender" };
export const APT_TYPE: Record<string, string> = {
  self_contained: "Self-contained",
  "1_bedroom": "1 Bedroom",
  "2_bedroom": "2 Bedroom",
  "3_bedroom": "3 Bedroom",
  other: "Other",
};
