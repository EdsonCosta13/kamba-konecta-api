import { OpportunityPolicy } from '../opportunities/opportunity.policy';
import type { AuthUser } from '../users/user.types';
import { ApplicationPolicy } from './application.policy';

const volunteer: AuthUser = {
  id: 'v',
  name: 'Ana',
  email: 'ana@example.com',
  role: 'voluntario',
  organizationId: null,
};
const organization: AuthUser = {
  id: 'o',
  name: 'Mar Limpo Angola',
  email: 'org@example.com',
  role: 'organizacao',
  organizationId: 'org-1',
};
const orphan: AuthUser = { ...organization, organizationId: null };

// Secção 4: quem pode fazer o quê. Que registos cada um vê decide-se nas queries (404).
describe('políticas', () => {
  it('só um voluntário se candidata e cancela (RN-35)', () => {
    const policy = new ApplicationPolicy();
    expect(policy.volunteer(volunteer)).toBe(true);
    expect(policy.volunteer(organization)).toBe(false);
    expect(policy.volunteer(null)).toBe(false);
  });

  it('só uma organização com organização avalia candidaturas e publica (RN-20)', () => {
    const applications = new ApplicationPolicy();
    const opportunities = new OpportunityPolicy();
    for (const can of [
      (u: AuthUser | null) => applications.review(u),
      (u: AuthUser | null) => opportunities.manage(u),
    ]) {
      expect(can(organization)).toBe(true);
      expect(can(orphan)).toBe(false);
      expect(can(volunteer)).toBe(false);
      expect(can(null)).toBe(false);
    }
  });
});
