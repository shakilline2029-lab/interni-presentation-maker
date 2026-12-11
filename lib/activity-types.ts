// Activity-log shared types + labels (client-safe: no node imports).
// The server implementation lives in lib/activity.ts.

export type ActivityEvent =
  | "app_open"
  | "account_created"
  | "submission_created"
  | "submission_edited"
  | "submission_resubmitted"
  | "admin_open"
  | "admin_pin_failed";

export interface DeviceInfo {
  type: "mobile" | "tablet" | "desktop";
  os: string;
  browser: string;
}

export interface ActivityEntry {
  id: string;
  ts: string; // ISO timestamp
  event: ActivityEvent;
  name?: string;
  roll?: string;
  accountId?: string;
  presentationId?: string;
  ip?: string;
  device: DeviceInfo;
}

/** Bengali label for each event (admin panel display). */
export const ACTIVITY_LABELS: Record<ActivityEvent, string> = {
  app_open: "অ্যাপ খোলা",
  account_created: "অ্যাকাউন্ট তৈরি",
  submission_created: "জমা দেওয়া",
  submission_edited: "সম্পাদনা",
  submission_resubmitted: "আবার জমা দেওয়া",
  admin_open: "অ্যাডমিন প্যানেল খোলা",
  admin_pin_failed: "ভুল অ্যাডমিন পিন",
};
