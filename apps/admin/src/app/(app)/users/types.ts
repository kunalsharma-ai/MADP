import type { AccessMatrix, RoleGrant, SectionAccess, UserStatus } from '@madp/contracts';

export interface UserRow {
  id: string;
  email: string;
  displayName: string;
  status: UserStatus;
  isPrimary: boolean;
  isSuperAdmin: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  createdAt: string;
  grants: RoleGrant[];
  access: AccessMatrix | null;
  sections: Partial<Record<string, SectionAccess>>;
  brands: string[];
  invite: { sentAt: string | null; problem: string | null; expiresAt: string; expired: boolean } | null;
  canChange: boolean;
}

export interface RoleRow {
  key: string;
  name: string;
  description: string;
  permissions: string[];
  system: boolean;
  access: AccessMatrix | null;
  defaultBrands: string[] | null;
  holders: number;
}

/** What the signed-in admin may do on this screen. */
export interface Can {
  create: boolean;
  edit: boolean;
  delete: boolean;
  manage: boolean;
  primary: boolean;
}
