export type AppErrorCode =
  | "CONFIGURATION_MISSING"
  | "AUTH_FAILED"
  | "PROFILE_MISSING"
  | "UNAUTHORIZED"
  | "LOCATION_PERMISSION_DENIED"
  | "LOCATION_SERVICES_DISABLED"
  | "LOCATION_TIMEOUT"
  | "LOCATION_UNAVAILABLE"
  | "INVALID_COORDINATES"
  | "NETWORK_OFFLINE"
  | "BACKEND_FAILED"
  | "RECIPIENT_MISSING"
  | "QUEUE_CORRUPT"
  | "SMS_FAILED"
  | "SMS_UNAVAILABLE"
  | "SMS_PERMISSION_DENIED"
  | "SMS_PERMISSION_BLOCKED"
  | "SMS_NO_SIM"
  | "SMS_NO_SERVICE"
  | "SMS_CARRIER_REJECTED"
  | "SMS_RESULT_UNKNOWN"
  | "CONFLICT";

export class AppError extends Error {
  constructor(public readonly code: AppErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AppError";
  }
}

export function toSafeError(error: unknown, fallback: AppErrorCode = "BACKEND_FAILED"): AppError {
  if (error instanceof AppError) return error;
  return new AppError(fallback);
}
