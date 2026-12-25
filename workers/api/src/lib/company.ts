export const DEMO_COMPANY_ID = 'co-minato';

export function ownsR2Key(companyId: string, r2Key: string | null | undefined): boolean {
  return Boolean(r2Key && r2Key.startsWith(`${companyId}/`));
}
