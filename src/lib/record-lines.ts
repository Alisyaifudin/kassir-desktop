import type { LineClassification, ReportCategory } from "~/services/report";

export type LineAccess = {
  /** Basic: only lines classified into a built-in category. */
  basic: boolean;
  /** Full: every line, including custom categories and unclassified lines. */
  full: boolean;
};

export function canViewLine(
  lineId: string,
  linesByLine: ReadonlyMap<string, LineClassification>,
  categories: readonly Pick<ReportCategory, "id" | "builtin">[],
  access: LineAccess,
): boolean {
  if (access.full) return true;
  if (!access.basic) return false;
  const categoryId = linesByLine.get(lineId)?.categoryId;
  if (categoryId === undefined) return false;
  return categories.some((category) => category.id === categoryId && category.builtin);
}

export function linesById(lines: readonly LineClassification[]): Map<string, LineClassification> {
  return new Map(lines.map((line) => [line.lineId, line]));
}
