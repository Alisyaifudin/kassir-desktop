/** Field labels shared by the customer row and its loading skeleton. */
export const FIELD_LABELS = { name: "Nama", phone: "No. HP" } as const;

/** The row's field grid, held by both the real card and its skeleton. */
export const SKELETON_ROW = "grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end";
