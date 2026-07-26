import Geolocation, { type GeoPosition } from "react-native-geolocation-service";
import { NativeModules, PermissionsAndroid, Platform } from "react-native";
import { AppError } from "../utils/errors";
import { latitudeSchema, longitudeSchema } from "../utils/validation";

type NativeAddress = {
  featureName?: string;
  thoroughfare?: string;
  subLocality?: string;
  locality?: string;
  subAdminArea?: string;
  adminArea?: string;
  postalCode?: string;
  countryName?: string;
};

type AlertStreamNative = {
  reverseGeocode: (latitude: number, longitude: number) => Promise<NativeAddress | null>;
  speak: (text: string, language: string) => Promise<void>;
};

const native = NativeModules.AlertStreamNative as AlertStreamNative;

export type CapturedLocation = {
  latitude: number;
  longitude: number;
  accuracy?: number;
  capturedAt: string;
};

async function requestPermission(): Promise<void> {
  if (Platform.OS !== "android") return;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  if (result !== PermissionsAndroid.RESULTS.GRANTED) throw new AppError("LOCATION_PERMISSION_DENIED");
}

export async function captureCurrentLocation(): Promise<CapturedLocation> {
  await requestPermission();
  const position = await new Promise<GeoPosition>((resolve, reject) => {
    Geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 60000,
      forceRequestLocation: false,
      showLocationDialog: true
    });
  }).catch(error => {
    const code = typeof error === "object" && error !== null && "code" in error ? Number(error.code) : 0;
    if (code === 1) throw new AppError("LOCATION_PERMISSION_DENIED");
    if (code === 3) throw new AppError("LOCATION_TIMEOUT");
    throw new AppError("LOCATION_UNAVAILABLE");
  });

  const latitude = latitudeSchema.parse(position.coords.latitude);
  const longitude = longitudeSchema.parse(position.coords.longitude);
  return {
    latitude,
    longitude,
    accuracy: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : undefined,
    capturedAt: new Date(position.timestamp).toISOString()
  };
}

export async function reverseGeocode(latitude: number, longitude: number, fallback: string): Promise<string> {
  try {
    const address = await native.reverseGeocode(latitude, longitude);
    if (!address) return fallback;
    const candidates = [address.thoroughfare, address.subLocality, address.locality, address.subAdminArea, address.adminArea, address.countryName];
    const unique = candidates.filter((value, index): value is string => Boolean(value) && candidates.indexOf(value) === index);
    return unique.slice(0, 3).join(", ") || fallback;
  } catch {
    return fallback;
  }
}

export async function reverseGeocodeWithTimeout(latitude: number, longitude: number, fallback: string, timeoutMs = 2000): Promise<{ areaName: string; lateAreaName: Promise<string | null> }> {
  let completedBeforeTimeout = false;
  const lookup = reverseGeocode(latitude, longitude, fallback);
  const areaName = await Promise.race([
    lookup.then(value => { completedBeforeTimeout = true; return value; }),
    new Promise<string>(resolve => setTimeout(() => resolve(fallback), timeoutMs))
  ]);
  const lateAreaName = lookup.then(value => !completedBeforeTimeout && value !== fallback ? value : null).catch(() => null);
  return { areaName, lateAreaName };
}

export async function speakStatus(text: string, language: string): Promise<void> {
  try {
    await native.speak(text, language);
  } catch {
    // Speech assistance must never block an emergency request.
  }
}
