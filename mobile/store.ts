export const DEMO_STORE_ID = "GW-DEMO-001";

export type KrogerStore = {
  locationId: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
};
