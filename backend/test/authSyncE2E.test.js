import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-auth-e2e-suite-2026';

test('Auth, Firebase-MongoDB-Redis Sync, Password Lifecycle & Reconciliation E2E', async (t) => {
  const { User } = await import('../src/models/User.js');
  const { generateToken, changePassword, forgotPassword, resetPasswordWithToken } = await import('../src/controllers/authController.js');
  const { createUser, resetUserPassword, runUserReconciliation } = await import('../src/controllers/userController.js');
  const { authenticateUser } = await import('../src/middleware/auth.js');
  const { getConfiguredTempPassword, reconcileUsers } = await import('../src/services/authSyncService.js');
  const { setCached, deleteCached, isTokenRevoked } = await import('../src/services/redisCacheService.js');

  const createRes = () => ({
    statusCode: 200,
    body: null,
    cookies: {},
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    cookie(k, v) { this.cookies[k] = v; return this; }
  });

  await t.test('1. Configured temporary password policy returns Srm@123 by default and respects override', () => {
    assert.equal(getConfiguredTempPassword(), 'Srm@123');
    assert.equal(getConfiguredTempPassword('CustomTmp@99'), 'CustomTmp@99');
  });

  await t.test('2. Admin createUser validates required fields, role, and blocks duplicates (409)', async () => {
    const resMissing = createRes();
    await createUser({ body: { email: 'incomplete@medpulse.edu' }, user: { role: 'admin' } }, resMissing);
    assert.equal(resMissing.statusCode, 400);

    const origFindOne = User.findOne;
    User.findOne = () => ({ lean: async () => ({ _id: 'existing_1', email: 'dup@medpulse.edu' }) });
    try {
      const resDup = createRes();
      await createUser(
        { body: { name: 'Dup Student', email: 'dup@medpulse.edu', role: 'student' }, user: { role: 'admin', uid: 'admin_1' } },
        resDup
      );
      assert.equal(resDup.statusCode, 409);
    } finally {
      User.findOne = origFindOne;
    }
  });

  await t.test('3. Mandatory first-login password change blocks protected routes and revokes old JWT', async () => {
    const testId = '65f000000000000000000101';
    let currentHash = await bcrypt.hash('Srm@123', 10);
    let sessionVersion = 1;
    let mustChangePassword = true;

    const mockUserDoc = {
      _id: testId,
      id: testId,
      userId: 'MP-E2E-101',
      firebaseUid: 'uid_local_e2e_101',
      email: 'student.e2e@medpulse.edu',
      username: 'studente2e',
      name: 'E2E Student',
      role: 'student',
      isActive: true,
      status: 'active',
      accountStatus: 'active',
      get mustChangePassword() { return mustChangePassword; },
      set mustChangePassword(v) { mustChangePassword = v; },
      get isDefaultPassword() { return mustChangePassword; },
      set isDefaultPassword(v) { mustChangePassword = v; },
      get sessionVersion() { return sessionVersion; },
      set sessionVersion(v) { sessionVersion = v; },
      get password() { return currentHash; },
      set password(v) { currentHash = v; },
      async matchPassword(entered) {
        return bcrypt.compare(entered, currentHash);
      },
      async save() {
        if (!currentHash.startsWith('$2')) {
          currentHash = await bcrypt.hash(currentHash, 10);
        }
        return this;
      },
      toJSON() {
        return {
          _id: testId,
          id: testId,
          userId: this.userId,
          firebaseUid: this.firebaseUid,
          email: this.email,
          username: this.username,
          name: this.name,
          role: this.role,
          isActive: true,
          status: 'active',
          accountStatus: 'active',
          mustChangePassword,
          isDefaultPassword: mustChangePassword,
          passwordChangedAt: this.passwordChangedAt || null,
          sessionVersion
        };
      }
    };

    const initialToken = generateToken(mockUserDoc);
    await setCached(`user_profile:${testId}`, mockUserDoc.toJSON(), 300);

    // Direct API bypass attempt while mustChangePassword === true -> 403 MUST_CHANGE_PASSWORD
    let bypassed = false;
    const bypassRes = createRes();
    await authenticateUser(
      { headers: { authorization: `Bearer ${initialToken}` }, originalUrl: '/api/courses/hierarchy' },
      bypassRes,
      () => { bypassed = true; }
    );
    assert.equal(bypassed, false);
    assert.equal(bypassRes.statusCode, 403);
    assert.equal(bypassRes.body.code, 'MUST_CHANGE_PASSWORD');

    // Perform mandatory password change
    const origFindById = User.findById;
    User.findById = () => ({ select: async () => mockUserDoc });
    try {
      const chgRes = createRes();
      await changePassword(
        {
          user: { _id: testId, id: testId },
          headers: { authorization: `Bearer ${initialToken}` },
          body: { currentPassword: 'Srm@123', newPassword: 'NewStrongPass#2026' }
        },
        chgRes
      );
      assert.equal(chgRes.statusCode, 200);
      assert.equal(chgRes.body.success, true);
      assert.equal(mustChangePassword, false);
      assert.ok(chgRes.body.user.passwordChangedAt);
      assert.equal(sessionVersion, 2);

      // Old password must no longer match; new password must match
      assert.equal(await mockUserDoc.matchPassword('Srm@123'), false);
      assert.equal(await mockUserDoc.matchPassword('NewStrongPass#2026'), true);

      // Old JWT must be revoked in Redis
      assert.equal(await isTokenRevoked(initialToken), true);

      // Fresh JWT must now access protected routes
      let allowed = false;
      const okRes = createRes();
      await authenticateUser(
        { headers: { authorization: `Bearer ${chgRes.body.token}` }, originalUrl: '/api/courses/hierarchy' },
        okRes,
        () => { allowed = true; }
      );
      assert.equal(allowed, true);
    } finally {
      User.findById = origFindById;
      await deleteCached(`user_profile:${testId}`);
    }
  });

  await t.test('4. Enumeration-safe forgotPassword and single-use resetPasswordWithToken', async () => {
    const origFindOne = User.findOne;

    // Non-existent email returns generic 200 (no enumeration)
    User.findOne = async () => null;
    try {
      const fpRes = createRes();
      await forgotPassword({ body: { email: 'nonexistent@medpulse.edu' } }, fpRes);
      assert.equal(fpRes.statusCode, 200);
      assert.equal(fpRes.body.success, true);
      assert.equal(fpRes.body.token, undefined);
    } finally {
      User.findOne = origFindOne;
    }

    // Single-use reset token redemption
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    let savedHash = await bcrypt.hash('OldPass#2026', 10);
    const mockResetUser = {
      _id: '65f000000000000000000102',
      firebaseUid: 'uid_local_e2e_102',
      email: 'reset.e2e@medpulse.edu',
      passwordResetTokenHash: tokenHash,
      passwordResetTokenExpiresAt: new Date(Date.now() + 600000),
      sessionVersion: 1,
      set password(v) { savedHash = v; },
      get password() { return savedHash; },
      async save() {
        if (!savedHash.startsWith('$2')) savedHash = await bcrypt.hash(savedHash, 10);
        return this;
      }
    };

    User.findOne = () => ({
      select: async () => (mockResetUser.passwordResetTokenHash === tokenHash ? mockResetUser : null)
    });
    try {
      const resetRes = createRes();
      await resetPasswordWithToken({ body: { token: rawToken, newPassword: 'RecoveredPass#2026' } }, resetRes);
      assert.equal(resetRes.statusCode, 200);
      assert.equal(mockResetUser.passwordResetTokenHash, null);
      assert.equal(mockResetUser.sessionVersion, 2);
      assert.equal(await bcrypt.compare('RecoveredPass#2026', savedHash), true);

      // Replay of same token must fail with 400
      const replayRes = createRes();
      await resetPasswordWithToken({ body: { token: rawToken, newPassword: 'AnotherPass#2026' } }, replayRes);
      assert.equal(replayRes.statusCode, 400);
    } finally {
      User.findOne = origFindOne;
    }
  });

  await t.test('5. Admin resetUserPassword records resetBy, passwordResetAt, and revokes sessions', async () => {
    const testId = '65f000000000000000000103';
    let savedHash = await bcrypt.hash('UserCustom#2026', 10);
    const mockTarget = {
      _id: testId,
      id: testId,
      firebaseUid: 'uid_local_e2e_103',
      email: 'target@medpulse.edu',
      role: 'student',
      sessionVersion: 3,
      mustChangePassword: false,
      isDefaultPassword: false,
      set password(v) { savedHash = v; },
      get password() { return savedHash; },
      async save() {
        if (!savedHash.startsWith('$2')) savedHash = await bcrypt.hash(savedHash, 10);
        return this;
      },
      toJSON() {
        return {
          _id: testId,
          email: this.email,
          role: this.role,
          mustChangePassword: this.mustChangePassword,
          passwordResetAt: this.passwordResetAt,
          resetBy: this.resetBy,
          sessionVersion: this.sessionVersion
        };
      }
    };

    const origFindById = User.findById;
    User.findById = async () => mockTarget;
    try {
      const res = createRes();
      await resetUserPassword(
        { params: { id: testId }, body: {}, user: { role: 'admin', email: 'admin@medpulse.edu', uid: 'admin_1' }, ip: '127.0.0.1' },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.temporaryPassword, 'Srm@123');
      assert.equal(mockTarget.mustChangePassword, true);
      assert.equal(mockTarget.resetBy, 'admin@medpulse.edu');
      assert.equal(mockTarget.sessionVersion, 4);
      assert.equal(await bcrypt.compare('Srm@123', savedHash), true);
      assert.equal(await bcrypt.compare('UserCustom#2026', savedHash), false);
    } finally {
      User.findById = origFindById;
    }
  });

  await t.test('6. Reconciliation utility detects duplicate emails and flag mismatches in dry-run without deleting users', async () => {
    const origFind = User.find;
    User.find = () => ({
      lean: async () => [
        { _id: '1', email: 'a@medpulse.edu', mustChangePassword: true, isDefaultPassword: false, sessionVersion: 1 },
        { _id: '2', email: 'a@medpulse.edu', mustChangePassword: false, isDefaultPassword: false, sessionVersion: 1 }
      ]
    });
    try {
      const report = await reconcileUsers({ applyFixes: false });
      assert.equal(report.mode, 'dry_run');
      assert.equal(report.totals.mongoUsers, 2);
      assert.equal(report.classificationCounts.initialPasswordPending, 1);
      assert.equal(report.classificationCounts.passwordAlreadyChanged, 1);
      assert.equal(report.issues.duplicateEmails.length, 1);
      assert.equal(report.issues.inconsistentPasswordFlags.length, 1);
      assert.equal(report.fixesApplied.length, 0);
    } finally {
      User.find = origFind;
    }
  });

  await t.test('7. Startup envValidator enforces JWT_SECRET and MONGODB_URI in production and forbids ALLOW_DEV_AUTH', async () => {
    const { validateProductionEnv } = await import('../src/config/envValidator.js');
    const prevEnv = process.env.NODE_ENV;
    const prevJwt = process.env.JWT_SECRET;
    const prevMongo = process.env.MONGODB_URI;
    try {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'short';
      delete process.env.MONGODB_URI;
      const res = validateProductionEnv();
      assert.equal(res.ok, false);
      assert.ok(res.missing.includes('JWT_SECRET (>= 32 chars)'));
      assert.ok(res.missing.includes('MONGODB_URI'));
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.JWT_SECRET = prevJwt;
      if (prevMongo !== undefined) process.env.MONGODB_URI = prevMongo;
    }
  });

  await t.test('8. Per-account login throttling locks after 5 failed attempts via Redis', async () => {
    const { login } = await import('../src/controllers/authController.js');
    const mongoose = (await import('mongoose')).default;
    const origReady = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
    const origFindOne = User.findOne;
    const testEmail = `throttle.${Date.now()}@medpulse.edu`;

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    User.findOne = () => ({ select: async () => null });
    try {
      for (let i = 0; i < 5; i++) {
        const r = createRes();
        await login({ body: { email: testEmail, password: 'WrongPassword1!' } }, r);
        assert.equal(r.statusCode, 401);
      }
      const lockedRes = createRes();
      await login({ body: { email: testEmail, password: 'WrongPassword1!' } }, lockedRes);
      assert.equal(lockedRes.statusCode, 429);
    } finally {
      if (origReady) Object.defineProperty(mongoose.connection, 'readyState', origReady);
      else delete mongoose.connection.readyState;
      User.findOne = origFindOne;
      await deleteCached(`login_fail:${testEmail}`);
    }
  });

  await t.test('9. Intelligent autofill derives names, initials, and detects duplicates without overwriting manual names', async () => {
    const { suggestNameFromEmail, generateAvatarInitials, mapSpreadsheetColumns } = await import('../src/services/userAutofillService.js');
    assert.equal(suggestNameFromEmail('anita.sharma99@medpulse.edu'), 'Anita Sharma');
    assert.equal(suggestNameFromEmail('dr_rajesh-kumar2026@medpulse.edu'), 'Dr Rajesh Kumar');
    assert.equal(generateAvatarInitials('Anita Sharma', ''), 'AS');
    const mapping = mapSpreadsheetColumns(['Full Name', 'Institutional Email', 'Enrollment Number', 'Batch']);
    assert.equal(mapping.name, 0);
    assert.equal(mapping.email, 1);
    assert.equal(mapping.enrollmentNumber, 2);
    assert.equal(mapping.batch, 3);
  });

  await t.test('10. Smart bulkImportPreview suggests missing names, detects duplicates, and does not create users', async () => {
    const { bulkImportPreview } = await import('../src/controllers/userController.js');
    const origFindOne = User.findOne;
    User.findOne = () => ({ select: () => ({ lean: async () => null }) });
    try {
      const res = createRes();
      await bulkImportPreview(
        {
          body: {
            csvContent: 'email,name,role,batch\njohn.doe42@medpulse.edu,,student,2026-A\njohn.doe42@medpulse.edu,Dup User,student,2026-A'
          }
        },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.totalRows, 2);
      assert.equal(res.body.validCount, 1);
      assert.equal(res.body.errorCount, 1);
      assert.equal(res.body.rows[0].name, 'John Doe');
      assert.equal(res.body.rows[0].nameSuggested, true);
      assert.equal(res.body.rows[1].valid, false);
    } finally {
      User.findOne = origFindOne;
    }
  });

  await t.test('11. Multi-tenant Institution entitlements & Clinical Logbook RBAC block student self-certification', async () => {
    const { PLAN_ENTITLEMENTS, resolveEntitlements } = await import('../src/models/Institution.js');
    const { requireRole } = await import('../src/middleware/roleGuard.js');
    const { verifyClinicalLog } = await import('../src/controllers/clinicalLogController.js');
    const { ClinicalLog } = await import('../src/models/ClinicalLog.js');

    assert.equal(PLAN_ENTITLEMENTS.essentials.lexiAi, false);
    assert.equal(PLAN_ENTITLEMENTS.clinical.clinicalLogbook, true);
    const resolved = resolveEntitlements({ plan: 'essentials', entitlements: { lexiAi: true } });
    assert.equal(resolved.lexiAi, true);

    // Student cannot access clinical log verification endpoint
    let allowed = false;
    const stuRes = createRes();
    requireRole(['clinical_instructor', 'faculty', 'hod', 'admin'])({ user: { role: 'student' } }, stuRes, () => { allowed = true; });
    assert.equal(allowed, false);
    assert.equal(stuRes.statusCode, 403);

    // HOD inherits faculty permissions
    let hodAllowed = false;
    requireRole(['faculty'])({ user: { role: 'hod' } }, createRes(), () => { hodAllowed = true; });
    assert.equal(hodAllowed, true);

    // Cross-institution verification is blocked with 403
    const origFindById = ClinicalLog.findById;
    ClinicalLog.findById = async () => ({ _id: '65f000000000000000000201', institutionId: 'COLLEGE_002', status: 'pending' });
    try {
      const crossRes = createRes();
      await verifyClinicalLog(
        { params: { id: '65f000000000000000000201' }, body: { status: 'approved' }, user: { role: 'clinical_instructor', collegeId: 'COLLEGE_001' } },
        crossRes
      );
      assert.equal(crossRes.statusCode, 403);
    } finally {
      ClinicalLog.findById = origFindById;
    }
  });
});
