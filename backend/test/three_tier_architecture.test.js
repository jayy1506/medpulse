import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  getInstitutionCacheVersion,
  invalidateInstitutionCaches
} from '../src/services/syncEventService.js';
import {
  enqueueBackgroundJob,
  getBackgroundJobStatus
} from '../src/jobs/jobQueueService.js';
import {
  getFacultyDashboardSummary,
  getFacultyStudentOverview,
  getFacultyStudentSection
} from '../src/controllers/facultyStudentController.js';
import { User } from '../src/models/User.js';
import { Chapter } from '../src/models/Chapter.js';
import { Subtopic } from '../src/models/Subtopic.js';
import { Course } from '../src/models/Course.js';
import { Progress } from '../src/models/Progress.js';
import { Attempt } from '../src/models/Attempt.js';
import { ClinicalLog } from '../src/models/ClinicalLog.js';
import { ClinicalPosting } from '../src/models/ClinicalPosting.js';
import { VideoProgress } from '../src/models/VideoProgress.js';
import { VideoLecture } from '../src/models/VideoLecture.js';
import { FacultyFeedback } from '../src/models/FacultyFeedback.js';
import { NovaChatLog } from '../src/models/NovaChatLog.js';

const makeRes = () => ({
  statusCode: 200,
  body: null,
  status(c) {
    this.statusCode = c;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  }
});

describe('Three-Tier Architecture: Sync Events, Background Jobs & v1 Faculty APIs', () => {
  it('1. invalidateInstitutionCaches bumps monotonic data-version token', async () => {
    const inst = `TEST_INST_${Date.now()}`;
    const v1 = await getInstitutionCacheVersion(inst);
    const v2 = await invalidateInstitutionCaches(inst);
    const v3 = await getInstitutionCacheVersion(inst);
    assert.notEqual(v1, v2);
    assert.equal(v2, v3);
  });

  it('2. enqueueBackgroundJob retries transient failures with backoff and deduplicates completed jobs', async () => {
    let attempts = 0;
    const idemKey = `test-job-${Date.now()}`;
    const first = await enqueueBackgroundJob({
      jobType: 'analytics_agg',
      idempotencyKey: idemKey,
      payload: { inst: 'COLLEGE_001' },
      maxAttempts: 3,
      baseDelayMs: 5,
      handler: async () => {
        attempts += 1;
        if (attempts < 2) throw new Error('Transient DB blip');
        return { processed: 42 };
      }
    });

    assert.equal(first.deduplicated, false);
    assert.equal(first.job.status, 'completed');
    assert.equal(first.job.attempts, 2);
    assert.deepEqual(first.job.result, { processed: 42 });

    // Second enqueue with same idempotencyKey must deduplicate without re-running handler
    const second = await enqueueBackgroundJob({
      jobType: 'analytics_agg',
      idempotencyKey: idemKey,
      handler: async () => {
        attempts += 100;
        return {};
      }
    });
    assert.equal(second.deduplicated, true);
    assert.equal(attempts, 2);

    const status = await getBackgroundJobStatus(idemKey);
    assert.equal(status.status, 'completed');
  });

  it('3. v1 Faculty split endpoints return dashboard summary, student overview, and section payloads', async () => {
    const stuId = new mongoose.Types.ObjectId();
    const m1 = mock.method(User, 'find', () => ({
      select: () => ({
        sort: () => ({
          lean: async () => [
            {
              _id: stuId,
              firebaseUid: 'fb-v1-1',
              name: 'Kavya Nair',
              email: 'kavya@medpulse.edu',
              role: 'student',
              collegeId: 'COLLEGE_001',
              nursingProgram: 'B.Sc. Nursing',
              accountStatus: 'active',
              createdAt: new Date('2026-03-01T00:00:00Z')
            }
          ]
        })
      })
    }));
    const m2 = mock.method(User, 'findOne', (q) => {
      if (q.role === 'student') {
        return {
          select: () => ({
            lean: async () => ({
              _id: stuId,
              firebaseUid: 'fb-v1-1',
              name: 'Kavya Nair',
              email: 'kavya@medpulse.edu',
              role: 'student',
              collegeId: 'COLLEGE_001',
              nursingProgram: 'B.Sc. Nursing',
              accountStatus: 'active',
              createdAt: new Date('2026-03-01T00:00:00Z')
            })
          })
        };
      }
      return { select: () => ({ lean: async () => ({ allowedSubjects: [] }) }) };
    });
    const m3 = mock.method(Chapter, 'countDocuments', async () => 4);
    const m4 = mock.method(Course, 'find', () => ({ lean: async () => [] }));
    const m5 = mock.method(Chapter, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m6 = mock.method(Subtopic, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m7 = mock.method(Progress, 'find', () => ({ lean: async () => [] }));
    const m8 = mock.method(Attempt, 'find', () => ({ lean: async () => [], sort: () => ({ lean: async () => [] }) }));
    const m9 = mock.method(ClinicalLog, 'find', () => ({ lean: async () => [], sort: () => ({ lean: async () => [] }) }));
    const m10 = mock.method(ClinicalPosting, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m11 = mock.method(VideoProgress, 'find', () => ({
      lean: async () => [],
      sort: () => ({ lean: async () => [] })
    }));
    const m12 = mock.method(VideoLecture, 'find', () => ({ lean: async () => [] }));
    const m13 = mock.method(FacultyFeedback, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m14 = mock.method(NovaChatLog, 'aggregate', async () => []);

    try {
      const dashRes = makeRes();
      await getFacultyDashboardSummary(
        { user: { uid: 'fac-v1', role: 'faculty', collegeId: 'COLLEGE_001' }, query: {} },
        dashRes
      );
      assert.equal(dashRes.statusCode, 200);
      assert.equal(dashRes.body.summary.enrolledStudents, 1);

      const ovRes = makeRes();
      await getFacultyStudentOverview(
        { params: { id: 'fb-v1-1' }, user: { uid: 'fac-v1', role: 'faculty', collegeId: 'COLLEGE_001' } },
        ovRes
      );
      assert.equal(ovRes.statusCode, 200);
      assert.equal(ovRes.body.profile.name, 'Kavya Nair');
      assert.equal(ovRes.body.summary.courseCompletion, 0);

      const clinRes = makeRes();
      await getFacultyStudentSection('clinical')(
        { params: { id: 'fb-v1-1' }, user: { uid: 'fac-v1', role: 'faculty', collegeId: 'COLLEGE_001' } },
        clinRes
      );
      assert.equal(clinRes.statusCode, 200);
      assert.equal(clinRes.body.clinical.verifiedHours, 0);
    } finally {
      [m1, m2, m3, m4, m5, m6, m7, m8, m9, m10, m11, m12, m13, m14].forEach((m) => m.mock.restore());
    }
  });
});
