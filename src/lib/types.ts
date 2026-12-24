export type Locale = "de" | "ro";
export type OrgRole = "owner" | "admin" | "member";
/** Ce face un membru în restaurant. null = general (vede tot). */
export type WorkPosition = "kueche" | "fahrer" | null;

export type FieldType = "text" | "textarea" | "number" | "date" | "time" | "select" | "checkbox";

export type JobField = {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
  /** Apare și în formularul public pentru clienți. */
  public?: boolean;
};

export type JobType = {
  id: string;
  org_id: string;
  name: string;
  color: string;
  fields: JobField[];
  public: boolean;
  sort: number;
};

export const JOB_STATUSES = [
  "neu",
  "geplant",
  "in_arbeit",
  "fertig",
  "unterwegs",
  "erledigt",
  "storniert",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Fluxul pizzeriei, în ordine: Nouă → Gata → În livrare → Livrată (+ Anulată). */
export const ORDER_FLOW: readonly JobStatus[] = ["neu", "fertig", "unterwegs", "erledigt", "storniert"];

/** Abholung: fără șofer, deci fără „În livrare". Nouă → Gata → Ridicată (+ Anulată). */
export const PICKUP_FLOW: readonly JobStatus[] = ["neu", "fertig", "erledigt", "storniert"];

export type Job = {
  id: string;
  org_id: string;
  job_type_id: string | null;
  title: string;
  status: JobStatus;
  scheduled_date: string | null;
  scheduled_time: string | null;
  address: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  notes: string | null;
  data: Record<string, unknown>;
  assignees: string[];
  source: "intern" | "online" | "telefon";
  created_by: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

export type Organization = {
  id: string;
  slug: string;
  name: string;
  industry: string;
  locale: Locale;
  phone: string | null;
  email: string | null;
  address: string | null;
  about: string | null;
  opening_hours: string | null;
  public_requests_enabled: boolean;
  plan: string;
  trial_ends_at: string;
};

export type Profile = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
};

export type Member = Profile & { role: OrgRole; position: WorkPosition };

export function memberName(p: Partial<Profile> | undefined | null): string {
  return p?.name || p?.email || "?";
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
