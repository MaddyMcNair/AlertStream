export type SmsSubscription = {
  subscriptionId: number;
  displayName: string;
  carrierName?: string;
  phoneNumberMasked?: string;
  isDefault: boolean;
};

export type SmsSendStatus =
  | "sent"
  | "delivery_pending"
  | "delivered"
  | "failed"
  | "permission_denied"
  | "no_sim"
  | "invalid_number"
  | "radio_unavailable"
  | "unknown";

export type SmsSendResult = {
  requestId: string;
  status: SmsSendStatus;
  errorCode?: string;
  partsCount: number;
};
