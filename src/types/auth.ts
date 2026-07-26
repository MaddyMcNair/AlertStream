export type AppLanguage = "en" | "ml";

export type UserProfile = {
  id: string;
  display_name: string | null;
  phone_number: string | null;
  preferred_language: AppLanguage;
  voice_assistance_enabled: boolean;
  created_at: string;
  updated_at: string;
};
