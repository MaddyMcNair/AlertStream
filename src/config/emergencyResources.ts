import type { TranslationKey } from "../i18n";
import { env } from "./env";

export type EmergencyContact = {
  id: string;
  labelKey: TranslationKey;
  phoneNumber: string;
  tone: "primary" | "fire" | "medical" | "police" | "control" | "coordinator";
};

const dialable = /^[+0-9*#]{2,20}$/;

export const resourceLocationLabel = env.resourceLocationLabel;

const configuredContacts: EmergencyContact[] = [
  { id: "emergency", labelKey: "nationalEmergencyService", phoneNumber: env.emergencyServicePhone, tone: "primary" },
  { id: "fire", labelKey: "fireAndRescue", phoneNumber: env.fireRescuePhone, tone: "fire" },
  { id: "ambulance", labelKey: "ambulance", phoneNumber: env.ambulancePhone, tone: "medical" },
  { id: "police", labelKey: "police", phoneNumber: env.policePhone, tone: "police" },
  { id: "control", labelKey: "disasterControlRoom", phoneNumber: env.disasterControlPhone, tone: "control" },
  { id: "coordinator", labelKey: "alertStreamCoordinator", phoneNumber: env.coordinatorPhone, tone: "coordinator" }
];

export const emergencyContacts = configuredContacts.filter(contact => dialable.test(contact.phoneNumber));
