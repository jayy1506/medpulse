import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ROLES, ROLE_PERMISSIONS, hasPermission } from '../src/config/rbacMatrix.js';
import { requireRole, requirePermission } from '../src/middleware/roleGuard.js';
import { createUserSchema } from '../src/schemas/index.js';

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(payload) { this.body = payload; return this; }
});

describe('Phase 3: Complete 7-Role RBAC Permission Matrix & Guards', () => {
  it('1. Defines all 7 required nursing ecosystem roles and non-empty permission sets', () => {
    const expected = ['super_admin', 'admin', 'principal', 'hod', 'faculty', 'clinical_instructor', 'student'];
    assert.deepEqual(ALL_ROLES, expected);
    for (const role of expected) {
      assert.ok(Array.isArray(ROLE_PERMISSIONS[role]) && ROLE_PERMISSIONS[role].length > 0, `Missing permissions for ${role}`);
    }
  });

  it('2. Enforces least-privilege boundaries across all 7 roles via hasPermission and requirePermission', async () => {
    // super_admin has wildcard
    assert.equal(hasPermission('super_admin', 'users:delete'), true);
    assert.equal(hasPermission('super_admin', 'any:future_perm'), true);

    // admin can manage users, principal can read users/audit but NOT delete users or reset passwords
    assert.equal(hasPermission('admin', 'users:delete'), true);
    assert.equal(hasPermission('principal', 'users:read'), true);
    assert.equal(hasPermission('principal', 'audit:read'), true);
    assert.equal(hasPermission('principal', 'users:delete'), false);
    assert.equal(hasPermission('principal', 'users:reset_password'), false);

    // hod can publish curriculum, faculty can author but not publish by default
    assert.equal(hasPermission('hod', 'curriculum:publish'), true);
    assert.equal(hasPermission('faculty', 'curriculum:author'), true);
    assert.equal(hasPermission('faculty', 'curriculum:publish'), false);

    // clinical_instructor can verify clinical logs but cannot author curriculum or delete users
    assert.equal(hasPermission('clinical_instructor', 'clinical:verify'), true);
    assert.equal(hasPermission('clinical_instructor', 'curriculum:author'), false);

    // student cannot verify clinical logs, read audit logs, or author assessments
    assert.equal(hasPermission('student', 'clinical:verify'), false);
    assert.equal(hasPermission('student', 'audit:read'), false);
    assert.equal(hasPermission('student', 'assessments:attempt'), true);

    // Explicit user permission override works when granted
    assert.equal(hasPermission('faculty', 'curriculum:publish', ['curriculum:publish']), true);

    // Middleware enforcement
    const resPrincipalDelete = createMockRes();
    let passedPrincipalDelete = false;
    requirePermission('users:delete')(
      { user: { uid: 'p1', role: 'principal' }, method: 'DELETE', originalUrl: '/api/users/1' },
      resPrincipalDelete,
      () => { passedPrincipalDelete = true; }
    );
    assert.equal(passedPrincipalDelete, false);
    assert.equal(resPrincipalDelete.statusCode, 403);

    const resPrincipalRead = createMockRes();
    let passedPrincipalRead = false;
    requirePermission('users:read')(
      { user: { uid: 'p1', role: 'principal' }, method: 'GET', originalUrl: '/api/users' },
      resPrincipalRead,
      () => { passedPrincipalRead = true; }
    );
    assert.equal(passedPrincipalRead, true);
  });

  it('3. requireRole respects role hierarchy (super_admin->admin, principal->hod/faculty, hod->faculty)', () => {
    const resPrincipal = createMockRes();
    let nextPrincipal = false;
    requireRole(['faculty'])(
      { user: { uid: 'p1', role: 'principal' }, method: 'GET', originalUrl: '/api/analytics/cohort' },
      resPrincipal,
      () => { nextPrincipal = true; }
    );
    assert.equal(nextPrincipal, true);

    const resStudentOnAdmin = createMockRes();
    let nextStudent = false;
    requireRole(['admin'])(
      { user: { uid: 's1', role: 'student' }, method: 'GET', originalUrl: '/api/users' },
      resStudentOnAdmin,
      () => { nextStudent = true; }
    );
    assert.equal(nextStudent, false);
    assert.equal(resStudentOnAdmin.statusCode, 403);
  });

  it('4. createUserSchema accepts all 7 roles and rejects unknown roles', () => {
    for (const role of ALL_ROLES) {
      const parsed = createUserSchema.safeParse({
        name: 'Test User',
        email: `${role}@medpulse.edu`,
        role
      });
      assert.equal(parsed.success, true, `Schema rejected valid role: ${role}`);
    }
    const invalid = createUserSchema.safeParse({
      name: 'Bad Role',
      email: 'bad@medpulse.edu',
      role: 'dean_unknown'
    });
    assert.equal(invalid.success, false);
  });
});
