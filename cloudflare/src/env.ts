export interface Env {
  ASSETS: Fetcher;
  FIREBASE_PROJECT_ID: string;
  APP_URL: string;
  PAYTR_TEST_MODE?: string;
  PAYTR_MERCHANT_ID?: string;
  PAYTR_MERCHANT_KEY?: string;
  PAYTR_MERCHANT_SALT?: string;
  /** Google service account key JSON (Firestore writes that rules forbid to clients). */
  FIREBASE_SERVICE_ACCOUNT?: string;
}
