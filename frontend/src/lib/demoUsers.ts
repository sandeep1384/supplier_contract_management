/**
 * Synthetic demo accounts (NFR-02), matching backend/app/seed.py. Sign-in is by email only
 * in the demo; SSO replaces it later (NFR-03). Shown on the sign-in page as one-click personas.
 */

import type { Role } from "@/api/types";

export interface DemoPersona {
  name: string;
  email: string;
  role: Role;
  division: string | null;
  hint: string;
}

const email = (name: string) => `${name.toLowerCase().replace(" ", ".")}@northstar.example`;

export const DEMO_PERSONAS: DemoPersona[] = [
  { name: "Priya Shah", email: email("Priya Shah"), role: "procurement", division: "Procurement", hint: "Full register, imports, audit, demo clock" },
  { name: "Ravi Menon", email: email("Ravi Menon"), role: "owner", division: "IT", hint: "Owns NS-IT-0001 IT Support Services" },
  { name: "Sara Kim", email: email("Sara Kim"), role: "owner", division: "IT", hint: "Ravi's delegate when he is out of office" },
  { name: "Grace Liu", email: email("Grace Liu"), role: "manager", division: "IT", hint: "IT manager — receives escalations" },
  { name: "Helen Carter", email: email("Helen Carter"), role: "leadership", division: null, hint: "Read-only, no confidential contracts" },
  { name: "Owen Hughes", email: email("Owen Hughes"), role: "owner", division: "HR", hint: "Owns the confidential HR contract" },
  { name: "Tom Okafor", email: email("Tom Okafor"), role: "procurement", division: "Procurement", hint: "Second Procurement user" },
];
