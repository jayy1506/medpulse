import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { computeStudentLifecycle, LIFECYCLE_STAGE_KEYS } from '../src/services/lifecycleService.js';
import { ClinicalLog } from '../src/models/ClinicalLog.js';
import { ClinicalPosting } from '../src/models/ClinicalPosting.js';
import { getSkillsPassport, updateClinicalPostingStatus } from '../src/controllers/clinicalLogController.js';

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(payload) { this.body = payload; return this; }
});

describe('Phase 4: Nursing Student Lifecycle & Clinical Studio Postings', () => {
  const originalLogFind = ClinicalLog.find;
  const originalPostingFind = ClinicalPosting.find;
  const originalPostingFindById = ClinicalPosting.findById;

  afterEach(() => {
    ClinicalLog.find = originalLogFind;
    ClinicalPosting.find = originalPostingFind;
    ClinicalPosting.findById = originalPostingFindById;
  });

  it('1. computeStudentLifecycle evaluates all 14 stages from admission to career_readiness', () => {
    assert.equal(LIFECYCLE_STAGE_KEYS.length, 14);

    const partial = computeStudentLifecycle({
      user: {
        firebaseUid: 'stu_1',
        name: 'Asha',
        email: 'asha@medpulse.edu',
        collegeId: 'COLLEGE_001',
        mustChangePassword: false,
        nursingProgram: 'B.Sc. Nursing',
        semester: 'Sem 3'
      },
      completedUnits: ['u1'],
      attempts: [],
      postings: [],
      clinicalLogs: []
    });
    assert.equal(partial.totalStages, 14);
    assert.equal(partial.completedStages, 5);
    assert.equal(partial.stages.find((s) => s.key === 'graduation').completed, false);

    const complete = computeStudentLifecycle({
      user: {
        firebaseUid: 'stu_1',
        name: 'Asha',
        email: 'asha@medpulse.edu',
        collegeId: 'COLLEGE_001',
        mustChangePassword: false,
        nursingProgram: 'B.Sc. Nursing',
        semester: 'Sem 8'
      },
      completedUnits: ['u1', 'u2', 'virtual-lab-1'],
      attempts: [{ scopeType: 'grand_final', percentage: 84, passed: true }],
      postings: [{ department: 'ICU', requiredHours: 24 }],
      clinicalLogs: [{ procedureName: 'IV Cannulation', hours: 24, status: 'approved' }]
    });
    assert.equal(complete.completedStages, 14);
    assert.equal(complete.completionPercentage, 100);
    assert.equal(complete.stages.find((s) => s.key === 'career_readiness').completed, true);
  });

  it('2. getSkillsPassport aggregates verifiedHours vs requiredHours and completionPercentage', async () => {
    ClinicalLog.find = () => ({
      sort() { return this; },
      lean: async () => [
        { status: 'approved', hours: 12, supervisionLevel: 'observed', procedureName: 'Vital Signs' },
        { status: 'approved', hours: 12, supervisionLevel: 'assisted', procedureName: 'Wound Dressing' },
        { status: 'pending', hours: 4, supervisionLevel: 'observed', procedureName: 'Catheter Care' }
      ]
    });
    ClinicalPosting.find = () => ({
      sort() { return this; },
      lean: async () => [{ department: 'ICU', requiredHours: 48 }]
    });

    const req = { user: { uid: 'stu_1', role: 'student', collegeId: 'COLLEGE_001' }, query: {} };
    const res = createMockRes();
    await getSkillsPassport(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.passport.verifiedHours, 24);
    assert.equal(res.body.passport.requiredHours, 48);
    assert.equal(res.body.passport.completionPercentage, 50);
    assert.deepEqual(res.body.passport.assistedSkills, ['Wound Dressing']);
  });

  it('3. updateClinicalPostingStatus blocks cross-tenant updates with 403', async () => {
    ClinicalPosting.findById = async () => ({
      _id: '507f1f77bcf86cd799439013',
      institutionId: 'COLLEGE_001',
      status: 'in_progress'
    });

    const req = {
      params: { id: '507f1f77bcf86cd799439013' },
      body: { attendanceStatus: 'present', status: 'completed' },
      user: { uid: 'ci_2', role: 'clinical_instructor', collegeId: 'COLLEGE_002' }
    };
    const res = createMockRes();
    await updateClinicalPostingStatus(req, res);
    assert.equal(res.statusCode, 403);
    assert.match(res.body.error, /Cross-institution/i);
  });
});
