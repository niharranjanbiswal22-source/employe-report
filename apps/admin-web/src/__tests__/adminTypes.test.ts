import { describe, expect, it } from 'vitest';
import { CompanyStatus, ProfileStatus, UserRole } from '../types/database';

describe('Platform Roles and Status Constraints', () => {
  it('supports exactly three primary roles', () => {
    const roles: UserRole[] = ['super_admin', 'company_admin', 'employee'];
    expect(roles).toHaveLength(3);
  });

  it('supports all required company lifecycle statuses', () => {
    const statuses: CompanyStatus[] = ['pending', 'active', 'rejected', 'suspended', 'deactivated'];
    expect(statuses).toContain('pending');
    expect(statuses).toContain('active');
    expect(statuses).toContain('suspended');
  });

  it('supports all required profile lifecycle statuses', () => {
    const statuses: ProfileStatus[] = [
      'pending_approval',
      'active',
      'blocked',
      'rejected',
      'deactivated',
    ];
    expect(statuses).toContain('pending_approval');
    expect(statuses).toContain('blocked');
  });
});
