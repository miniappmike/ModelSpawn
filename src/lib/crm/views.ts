// Admin → CRM's sections (?tab=crm&view=…).
export const CRM_VIEWS = [
  { id: "followups", label: "Follow-ups" },
  { id: "blasts", label: "New Drop" },
  { id: "prices", label: "Price Drop" },
  { id: "templates", label: "Templates" },
  { id: "sent", label: "Sent" },
  { id: "rules", label: "Alert rules" },
] as const;
export type CrmView = (typeof CRM_VIEWS)[number]["id"];
export const parseCrmView = (v: unknown): CrmView => (CRM_VIEWS.some((x) => x.id === v) ? (v as CrmView) : "followups");
