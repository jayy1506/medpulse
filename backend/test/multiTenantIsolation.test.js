import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Institution, PLAN_ENTITLEMENTS, resolveEntitlements } from '../src/models/Institution.js';
import { User } from '../src/models/User.js';
import { ClinicalLog } from '../src/models/ClinicalLog.js';
import { CurriculumDraft } from '../src/models/CurriculumDraft.js';
import { AdminAuditLog } from '../src/models/AdminAuditLog.js';
import { requireEntitlement } from '../src/middleware/entitlementGuard.js';
import { getUserProfileDetails, updateUser, listUsers, exportUsersCsv } from '../src/controllers/userController.js';
import { verifyClinicalLog } from '../src/controllers/clinicalLogController.js';
import { reviewDraft, deleteDraft } from '../src/controllers/studioController.js';

const createMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    setHeader(k, v) {
      this.headers[k] = v;
    }
  };
  return res;
};

describe('Phase 2: Multi-Tenant Institutional Isolation & Entitlement Enforcement', () => {
  const originalReadyStateDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  const originalInstFindOne = Institution.findOne;
  const originalUserFindById = User.findById;
  const originalUserFind = User.find;
  const originalUserCount = User.countDocuments;
  const originalUserAggregate = User.aggregate;
  const originalLogFindById = ClinicalLog.findById;
  const originalDraftFindById = CurriculumDraft.findById;
  const originalAuditCreate = AdminAuditLog.create;

  afterEach(() => {
    if (originalReadyStateDesc) {
      Object.defineProperty(mongoose.connection, 'readyState', originalReadyStateDesc);
    }
    Institution.findOne = originalInstFindOne;
    User.findById = originalUserFindById;
    User.find = originalUserFind;
    User.countDocuments = originalUserCount;
    User.aggregate = originalUserAggregate;
    ClinicalLog.findById = originalLogFindById;
    CurriculumDraft.findById = originalDraftFindById;
    AdminAuditLog.create = originalAuditCreate;
  });

  it('1. PLAN_ENTITLEMENTS and resolveEntitlements distinguish essentials, intelligence, clinical, and enterprise plans', () => {
    assert.equal(PLAN_ENTITLEMENTS.essentials.lexiAi, false);
    assert.equal(PLAN_ENTITLEMENTS.essentials.clinicalLogbook, false);
    assert.equal(PLAN_ENTITLEMENTS.intelligence.lexiAi, true);
    assert.equal(PLAN_ENTITLEMENTS.intelligence.clinicalLogbook, false);
    assert.equal(PLAN_ENTITLEMENTS.clinical.clinicalLogbook, true);
    assert.equal(PLAN_ENTITLEMENTS.enterprise.customBranding, true);

    const resolved = resolveEntitlements({ plan: 'essentials', entitlements: { lexiAi: true } });
    assert.equal(resolved.lexiAi, true);
    assert.equal(resolved.clinicalLogbook, false);
  });

  it('2. requireEntitlement blocks 403 when feature is disabled for tenant or institution is suspended, and allows super_admin', async () => {
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    Institution.findOne = ({ institutionId }) => ({
      lean: async () => {
        if (institutionId === 'COLLEGE_ESSENTIALS') {
          return {
            institutionId: 'COLLEGE_ESSENTIALS',
            status: 'active',
            plan: 'essentials',
            entitlements: { ...PLAN_ENTITLEMENTS.essentials }
          };
        }
        if (institutionId === 'COLLEGE_SUSPENDED') {
          return {
            institutionId: 'COLLEGE_SUSPENDED',
            status: 'suspended',
            plan: 'enterprise',
            entitlements: { ...PLAN_ENTITLEMENTS.enterprise }
          };
        }
        return {
          institutionId,
          status: 'active',
          plan: 'clinical',
          entitlements: { ...PLAN_ENTITLEMENTS.clinical }
        };
      }
    });

    // Disabled feature on essentials plan
    const req1 = { user: { uid: 'stu_1', role: 'student', collegeId: 'COLLEGE_ESSENTIALS' } };
    const res1 = createMockRes();
    let next1 = false;
    await requireEntitlement('clinicalLogbook')(req1, res1, () => { next1 = true; });
    assert.equal(next1, false);
    assert.equal(res1.statusCode, 403);
    assert.match(res1.body.error, /clinicalLogbook/);

    // Suspended institution blocked
    const req2 = { user: { uid: 'fac_1', role: 'faculty', collegeId: 'COLLEGE_SUSPENDED' } };
    const res2 = createMockRes();
    let next2 = false;
    await requireEntitlement('questionBank')(req2, res2, () => { next2 = true; });
    assert.equal(next2, false);
    assert.equal(res2.statusCode, 403);
    assert.match(res2.body.error, /suspended/);

    // Super admin bypasses tenant feature gate
    const req3 = { user: { uid: 'sa_1', role: 'super_admin', collegeId: 'COLLEGE_ESSENTIALS' } };
    const res3 = createMockRes();
    let next3 = false;
    await requireEntitlement('clinicalLogbook')(req3, res3, () => { next3 = true; });
    assert.equal(next3, true);
  });

  it('3. Cross-tenant admin is blocked (403) from viewing or editing users in another institution', async () => {
    const targetUser = {
      _id: '507f1f77bcf86cd799439011',
      name: 'Tenant A Student',
      email: 'a@college1.edu',
      role: 'student',
      collegeId: 'COLLEGE_001'
    };

    User.findById = () => ({
      lean: async () => targetUser,
      ...targetUser
    });

    // Admin from COLLEGE_002 tries to view Tenant A student
    const reqView = {
      params: { id: targetUser._id },
      user: { uid: 'adm_2', role: 'admin', collegeId: 'COLLEGE_002' }
    };
    const resView = createMockRes();
    await getUserProfileDetails(reqView, resView);
    assert.equal(resView.statusCode, 403);
    assert.match(resView.body.error, /Cross-institution/i);

    // Admin from COLLEGE_002 tries to edit Tenant A student
    const reqEdit = {
      params: { id: targetUser._id },
      body: { name: 'Hacked' },
      user: { uid: 'adm_2', role: 'admin', collegeId: 'COLLEGE_002' }
    };
    const resEdit = createMockRes();
    await updateUser(reqEdit, resEdit);
    assert.equal(resEdit.statusCode, 403);
    assert.match(resEdit.body.error, /Cross-institution/i);
  });

  it('4. listUsers and exportUsersCsv strictly scope MongoDB queries by caller collegeId for non-super_admin', async () => {
    AdminAuditLog.create = async () => ({});
    const capturedFilters = [];
    User.find = (filter) => {
      capturedFilters.push(filter);
      return {
        sort() { return this; },
        skip() { return this; },
        limit() { return this; },
        lean: async () => []
      };
    };
    User.countDocuments = async () => 0;
    User.aggregate = async () => [];

    const reqList = {
      query: { search: 'alice' }, // bypass default cache key to inspect live filter
      user: { uid: 'adm_2', role: 'admin', collegeId: 'COLLEGE_002' }
    };
    await listUsers(reqList, createMockRes());
    assert.equal(capturedFilters[0].collegeId, 'COLLEGE_002');

    const reqExport = {
      user: { uid: 'adm_2', role: 'admin', collegeId: 'COLLEGE_002' }
    };
    await exportUsersCsv(reqExport, createMockRes());
    assert.equal(capturedFilters[1].collegeId, 'COLLEGE_002');
  });

  it('5. Cross-tenant clinical instructor is blocked (403) from verifying clinical logs of another institution', async () => {
    ClinicalLog.findById = async () => ({
      _id: '507f1f77bcf86cd799439012',
      institutionId: 'COLLEGE_001',
      studentId: 'stu_1',
      status: 'pending'
    });

    const req = {
      params: { id: '507f1f77bcf86cd799439012' },
      body: { status: 'approved' },
      user: { uid: 'ci_2', role: 'clinical_instructor', collegeId: 'COLLEGE_002' }
    };
    const res = createMockRes();
    await verifyClinicalLog(req, res);
    assert.equal(res.statusCode, 403);
    assert.match(res.body.error, /Cross-institution/i);
  });

  it('6. Cross-tenant faculty/admin is blocked (403) from reviewing or deleting Studio drafts of another institution', async () => {
    CurriculumDraft.findById = async () => ({
      _id: '507f1f77bcf86cd799439014',
      institutionId: 'COLLEGE_001',
      subject: 'Biochemistry',
      status: 'pending_review',
      createdBy: { uid: 'fac_1' }
    });

    const reqReview = {
      params: { id: '507f1f77bcf86cd799439014' },
      body: { action: 'approve' },
      user: { uid: 'fac_2', role: 'faculty', collegeId: 'COLLEGE_002' }
    };
    const resReview = createMockRes();
    await reviewDraft(reqReview, resReview);
    assert.equal(resReview.statusCode, 403);
    assert.match(resReview.body.error, /Cross-institution/i);

    const reqDelete = {
      params: { id: '507f1f77bcf86cd799439014' },
      user: { uid: 'adm_2', role: 'admin', collegeId: 'COLLEGE_002' }
    };
    const resDelete = createMockRes();
    await deleteDraft(reqDelete, resDelete);
    assert.equal(resDelete.statusCode, 403);
    assert.match(resDelete.body.error, /Cross-institution/i);
  });
});
