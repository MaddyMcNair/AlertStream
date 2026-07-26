import Config from "react-native-config";

const directSmsReceiverPhones = (
  Config.DIRECT_SMS_RECEIVER_PHONES
  || Config.DIRECT_SMS_RECEIVER_PHONE
  || Config.TEST_ADMIN_PHONE
  || ""
)
  .split(",")
  .map(value => value.trim())
  .filter(Boolean);

export const env = {
  supabaseUrl: Config.SUPABASE_URL ?? "",
  supabaseKey: Config.SUPABASE_PUBLISHABLE_KEY ?? "",
  presentationMode: Config.PRESENTATION_MODE === "true",
  demoVictimEmail: Config.DEMO_VICTIM_EMAIL ?? "",
  demoVictimPassword: Config.DEMO_VICTIM_PASSWORD ?? "",
  directSmsReceiverPhones,
  volumeSosDefaultEnabled: Config.EXPO_PUBLIC_ENABLE_VOLUME_SOS === "true",
  resourceLocationLabel: Config.RESOURCE_LOCATION_LABEL || "",
  emergencyServicePhone: Config.EMERGENCY_SERVICE_PHONE || "",
  fireRescuePhone: Config.FIRE_RESCUE_PHONE || "",
  ambulancePhone: Config.AMBULANCE_PHONE || "",
  policePhone: Config.POLICE_PHONE || "",
  disasterControlPhone: Config.DISASTER_CONTROL_PHONE || "",
  coordinatorPhone: Config.ALERTSTREAM_COORDINATOR_PHONE || ""
};

export const clientConfigurationErrors = [
  env.presentationMode && env.supabaseUrl && !env.demoVictimEmail ? "DEMO_VICTIM_EMAIL" : null,
  env.presentationMode && env.supabaseUrl && !env.demoVictimPassword ? "DEMO_VICTIM_PASSWORD" : null,
].filter((value): value is string => value !== null);
