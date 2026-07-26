import type { AppLanguage } from "../types/auth";
import type { Incident } from "../types/incidents";

export const humanRequestId = (uuid: string): string => `AS-${uuid.replace(/-/g, "").slice(0, 6).toUpperCase()}`;

export const formatDistance = (meters?: number): string => {
  if (meters == null) return "-";
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
};

export const formatTime = (iso: string, language: AppLanguage): string =>
  new Intl.DateTimeFormat(language === "ml" ? "ml-IN" : "en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(iso));

export const googleMapsUrl = (incident: Pick<Incident, "latitude" | "longitude">): string =>
  `https://www.google.com/maps/search/?api=1&query=${incident.latitude},${incident.longitude}`;

