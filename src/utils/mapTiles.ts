export const DEFAULT_MAP_ZOOM = 15;
const MAX_LATITUDE = 85.05112878;

export function coordinatesToTile(latitude: number, longitude: number, zoom = DEFAULT_MAP_ZOOM) {
  const clippedLatitude = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude));
  const scale = 2 ** zoom;
  const x = ((longitude + 180) / 360) * scale;
  const radians = clippedLatitude * Math.PI / 180;
  const y = (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 * scale;
  return { x, y };
}
