import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  listFacultyStudents,
  exportFacultyStudentsCsv,
  getFacultyStudentDetail,
  addFacultyStudentFeedback
} from '../src/controllers/facultyStudentController.js';
import { User } from '../src/models/User.js';
import { Attempt } from '../src/models/Attempt.js';
import { Progress } from '../src/models/Progress.js';
import { Chapter } from '../src/models/Chapter.js';
import { Subtopic } from '../src/models/Subtopic.js';
import { Course } from '../src/models/Course.js';
import { ClinicalLog } from '../src/models/ClinicalLog.js';
import { ClinicalPosting } from '../src/models/ClinicalPosting.js';
import { VideoProgress } from '../src/models/VideoProgress.js';
import { VideoLecture } from '../src/models/VideoLecture.js';
import { FacultyFeedback } from '../src/models/FacultyFeedback.js';
import { NovaChatLog } from '../src/models/NovaChatLog.js';

const makeRes = () => {
  const headers = {};
  return {
    statusCode: 200,
    body: null,
    headers,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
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
    }
  };
};

describe('Faculty Student Roster & 360° Profile Controller', () => {
  it('1. Enrollment-first roster includes enrolled students with zero attempts and zero progress as Not Started', async () => {
    const stuId = new mongoose.Types.ObjectId();
    const mockStudents = [
      {
        _id: stuId,
        userId: 'USR-101',
        firebaseUid: 'fb-stu-101',
        name: 'Ananya Sharma',
        email: 'ananya@medpulse.edu',
        role: 'student',
        nursingProgram: 'B.Sc. Nursing',
        semester: 'Semester IV',
        batch: '2025-A',
        allowedSubjects: ['Anatomy', 'Physiology'],
        collegeId: 'COLLEGE_001',
        accountStatus: 'active',
        createdAt: new Date('2026-01-10T00:00:00Z')
      }
    ];

    const m1 = mock.method(User, 'find', () => ({
      select: () => ({
        sort: () => ({
          lean: async () => mockStudents
        })
      })
    }));
    const m2 = mock.method(User, 'findOne', () => ({
      select: () => ({
        lean: async () => ({ allowedSubjects: [] })
      })
    }));
    const m3 = mock.method(Chapter, 'countDocuments', async () => 10);
    const m4 = mock.method(Attempt, 'find', () => ({
      sort: () => ({ lean: async () => [] })
    }));
    const m5 = mock.method(Progress, 'find', () => ({ lean: async () => [] }));
    const m6 = mock.method(ClinicalLog, 'find', () => ({ lean: async () => [] }));
    const m7 = mock.method(VideoProgress, 'find', () => ({ lean: async () => [] }));

    try {
      const req = {
        user: { uid: 'fac-1', role: 'faculty', collegeId: 'COLLEGE_001' },
        query: {}
      };
      const res = makeRes();
      await listFacultyStudents(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.summary.enrolledStudents, 1);
      assert.equal(res.body.summary.totalSubmissions, 0);
      assert.equal(res.body.summary.averageCohortScore, null);
      assert.equal(res.body.students.length, 1);

      const stu = res.body.students[0];
      assert.equal(stu.name, 'Ananya Sharma');
      assert.equal(stu.courseCompletion, 0);
      assert.equal(stu.testsAttempted, 0);
      assert.equal(stu.averageScore, null);
      assert.equal(stu.assessmentStatus, 'Not Started');
      assert.equal(stu.lastActivityAt, null);
    } finally {
      m1.mock.restore();
      m2.mock.restore();
      m3.mock.restore();
      m4.mock.restore();
      m5.mock.restore();
      m6.mock.restore();
      m7.mock.restore();
    }
  });

  it('2. Blocks cross-institution student 360° profile access with 403', async () => {
    const m1 = mock.method(User, 'findOne', (query) => {
      if (query.role === 'student') {
        return {
          select: () => ({
            lean: async () => ({
              _id: new mongoose.Types.ObjectId(),
              name: 'Other College Student',
              email: 'other@college2.edu',
              role: 'student',
              collegeId: 'COLLEGE_002'
            })
          })
        };
      }
      return { select: () => ({ lean: async () => ({ allowedSubjects: [] }) }) };
    });

    try {
      const req = {
        params: { id: 'other@college2.edu' },
        user: { uid: 'fac-1', role: 'faculty', collegeId: 'COLLEGE_001' }
      };
      const res = makeRes();
      await getFacultyStudentDetail(req, res);
      assert.equal(res.statusCode, 403);
      assert.match(res.body.error, /Cross-institution/i);
    } finally {
      m1.mock.restore();
    }
  });

  it('3. CSV export neutralizes spreadsheet formula injection and includes Not Started students', async () => {
    const mockStudents = [
      {
        _id: new mongoose.Types.ObjectId(),
        firebaseUid: 'fb-stu-inj',
        name: '=CMD|calc',
        email: 'inj@medpulse.edu',
        role: 'student',
        nursingProgram: 'GNM',
        semester: 'Sem 1',
        batch: 'B1',
        allowedSubjects: [],
        collegeId: 'COLLEGE_001',
        accountStatus: 'active'
      }
    ];

    const m1 = mock.method(User, 'find', () => ({
      select: () => ({ sort: () => ({ lean: async () => mockStudents }) })
    }));
    const m2 = mock.method(User, 'findOne', () => ({
      select: () => ({ lean: async () => ({ allowedSubjects: [] }) })
    }));
    const m3 = mock.method(Chapter, 'countDocuments', async () => 5);
    const m4 = mock.method(Attempt, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m5 = mock.method(Progress, 'find', () => ({ lean: async () => [] }));
    const m6 = mock.method(ClinicalLog, 'find', () => ({ lean: async () => [] }));
    const m7 = mock.method(VideoProgress, 'find', () => ({ lean: async () => [] }));

    try {
      const req = {
        user: { uid: 'fac-1', role: 'admin', collegeId: 'COLLEGE_001' },
        query: {}
      };
      const res = makeRes();
      await exportFacultyStudentsCsv(req, res);
      assert.equal(res.statusCode, 200);
      assert.match(res.headers['content-type'], /text\/csv/);
      assert.match(res.body, /"'=CMD\|calc"/);
      assert.match(res.body, /"Not Started"/);
      assert.match(res.body, /"No activity"/);
    } finally {
      m1.mock.restore();
      m2.mock.restore();
      m3.mock.restore();
      m4.mock.restore();
      m5.mock.restore();
      m6.mock.restore();
      m7.mock.restore();
    }
  });

  it('4. addFacultyStudentFeedback validates comment and persists feedback for authorized student', async () => {
    const stuMongoId = new mongoose.Types.ObjectId();
    const m1 = mock.method(User, 'findOne', (query) => {
      if (query.role === 'student') {
        return {
          select: () => ({
            lean: async () => ({
              _id: stuMongoId,
              firebaseUid: 'fb-stu-200',
              name: 'Riya Patel',
              email: 'riya@medpulse.edu',
              role: 'student',
              collegeId: 'COLLEGE_001'
            })
          })
        };
      }
      return { select: () => ({ lean: async () => ({ allowedSubjects: [] }) }) };
    });
    const m2 = mock.method(FacultyFeedback, 'create', async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc
    }));

    try {
      const req = {
        params: { id: 'fb-stu-200' },
        user: { uid: 'fac-1', name: 'Dr. Mehta', role: 'faculty', collegeId: 'COLLEGE_001' },
        body: {
          subject: 'Anatomy',
          category: 'remediation',
          recommendedTopic: 'Respiratory System',
          comment: 'Review thoracic cage anatomy before next viva.'
        }
      };
      const res = makeRes();
      await addFacultyStudentFeedback(req, res);
      assert.equal(res.statusCode, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.feedback.category, 'remediation');
      assert.equal(res.body.feedback.institutionId, 'COLLEGE_001');
    } finally {
      m1.mock.restore();
      m2.mock.restore();
    }
  });

  it('5. getFacultyStudentDetail returns 360° structure even when student has zero academic activity', async () => {
    const stuMongoId = new mongoose.Types.ObjectId();
    const m1 = mock.method(User, 'findOne', (query) => {
      if (query.role === 'student') {
        return {
          select: () => ({
            lean: async () => ({
              _id: stuMongoId,
              firebaseUid: 'fb-stu-zero',
              name: 'Zero Activity Student',
              email: 'zero@medpulse.edu',
              role: 'student',
              collegeId: 'COLLEGE_001',
              createdAt: new Date('2026-02-01T00:00:00Z')
            })
          })
        };
      }
      return { select: () => ({ lean: async () => ({ allowedSubjects: [] }) }) };
    });
    const m2 = mock.method(Course, 'find', () => ({ lean: async () => [] }));
    const m3 = mock.method(Chapter, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m4 = mock.method(Subtopic, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m5 = mock.method(Progress, 'find', () => ({ lean: async () => [] }));
    const m6 = mock.method(Attempt, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m7 = mock.method(ClinicalLog, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m8 = mock.method(ClinicalPosting, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m9 = mock.method(VideoProgress, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m10 = mock.method(VideoLecture, 'find', () => ({ lean: async () => [] }));
    const m11 = mock.method(FacultyFeedback, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
    const m12 = mock.method(NovaChatLog, 'aggregate', async () => []);

    try {
      const req = {
        params: { id: 'fb-stu-zero' },
        user: { uid: 'fac-1', role: 'faculty', collegeId: 'COLLEGE_001' }
      };
      const res = makeRes();
      await getFacultyStudentDetail(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.summary.courseCompletion, 0);
      assert.equal(res.body.summary.testsAttempted, 0);
      assert.equal(res.body.summary.averageScore, null);
      assert.equal(res.body.timeline.length, 1);
      assert.equal(res.body.timeline[0].type, 'enrollment');
    } finally {
      m1.mock.restore();
      m2.mock.restore();
      m3.mock.restore();
      m4.mock.restore();
      m5.mock.restore();
      m6.mock.restore();
      m7.mock.restore();
      m8.mock.restore();
      m9.mock.restore();
      m10.mock.restore();
      m11.mock.restore();
      m12.mock.restore();
    }
  });
});
