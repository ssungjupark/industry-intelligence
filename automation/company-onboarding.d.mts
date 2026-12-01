export function applyCompanyOnboarding(
  tables: Record<string, Record<string, unknown>[]>,
  definitions: unknown,
): { sources: Array<{ id: string }>; changed: boolean };
