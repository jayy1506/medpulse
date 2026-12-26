import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYouTubeVideoId,
  parseIsoDuration,
  verifyYouTubeVideo
} from '../src/services/youtubeVerificationService.js';
import { VideoLecture } from '../src/models/VideoLecture.js';
import { VideoProgress } from '../src/models/VideoProgress.js';
import { User } from '../src/models/User.js';
import { updateLecture, recordVideoProgress } from '../src/controllers/videoLectureController.js';

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(payload) { this.body = payload; return this; }
});

describe('Curriculum Video Library & Verification Engine', () => {
  const origApiKey = process.env.YOUTUBE_API_KEY;
  const origLectureFindById = VideoLecture.findById;
  const origProgressFindOne = VideoProgress.findOne;
  const origProgressFindOneAndUpdate = VideoProgress.findOneAndUpdate;
  const origUserFindOne = User.findOne;

  afterEach(() => {
    if (origApiKey === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = origApiKey;
    VideoLecture.findById = origLectureFindById;
    VideoProgress.findOne = origProgressFindOne;
    VideoProgress.findOneAndUpdate = origProgressFindOneAndUpdate;
    User.findOne = origUserFindOne;
  });

  it('1. extractYouTubeVideoId and parseIsoDuration handle valid and invalid inputs', () => {
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=12'), 'dQw4w9WgXcQ');
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(extractYouTubeVideoId('https://example.com/not-youtube'), null);

    assert.deepEqual(parseIsoDuration('PT14M32S'), { seconds: 872, formatted: '14:32' });
    assert.deepEqual(parseIsoDuration('PT1H05M09S'), { seconds: 3909, formatted: '1:05:09' });
  });

  it('2. verifyYouTubeVideo handles YouTube Data API v3 verified, embed_disabled, and quota_exceeded states', async () => {
    process.env.YOUTUBE_API_KEY = 'test-yt-key';

    const verified = await verifyYouTubeVideo('dQw4w9WgXcQ', {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          items: [{
            snippet: {
              title: 'Cardiac Cycle Physiology',
              channelTitle: 'Ninja Nerd',
              defaultAudioLanguage: 'en',
              thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } }
            },
            contentDetails: { duration: 'PT22M10S' },
            status: { privacyStatus: 'public', embeddable: true }
          }]
        })
      })
    });
    assert.equal(verified.valid, true);
    assert.equal(verified.verificationStatus, 'verified');
    assert.equal(verified.duration, '22:10');
    assert.equal(verified.channel, 'Ninja Nerd');

    const embedBlocked = await verifyYouTubeVideo('dQw4w9WgXcQ', {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          items: [{
            snippet: { title: 'Blocked' },
            contentDetails: { duration: 'PT5M' },
            status: { privacyStatus: 'public', embeddable: false }
          }]
        })
      })
    });
    assert.equal(embedBlocked.valid, false);
    assert.equal(embedBlocked.verificationStatus, 'embed_disabled');

    const quota = await verifyYouTubeVideo('dQw4w9WgXcQ', {
      fetchImpl: async () => ({ ok: false, status: 403 })
    });
    assert.equal(quota.valid, false);
    assert.equal(quota.verificationStatus, 'quota_exceeded');
  });

  it('3. verifyYouTubeVideo falls back to YouTube oEmbed when YOUTUBE_API_KEY is unset', async () => {
    delete process.env.YOUTUBE_API_KEY;
    const oembedOk = await verifyYouTubeVideo('https://youtu.be/dQw4w9WgXcQ', {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          title: 'Respiratory Anatomy Overview',
          author_name: 'RegisteredNurseRN',
          thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
        })
      })
    });
    assert.equal(oembedOk.valid, true);
    assert.equal(oembedOk.channel, 'RegisteredNurseRN');

    const oembedMissing = await verifyYouTubeVideo('dQw4w9WgXcQ', {
      fetchImpl: async () => ({ ok: false, status: 404 })
    });
    assert.equal(oembedMissing.valid, false);
    assert.equal(oembedMissing.verificationStatus, 'unavailable');
  });

  it('4. updateLecture enforces cross-tenant 403 isolation and blocks faculty from publishing without HOD/Admin role', async () => {
    User.findOne = () => ({ select: () => ({ lean: async () => ({ allowedSubjects: [] }) }) });
    VideoLecture.findById = async () => ({
      _id: '507f1f77bcf86cd799439021',
      institutionId: 'COLLEGE_001',
      subjectId: 'anatomy',
      moduleId: 'anatomy-unit-1',
      youtubeVideoId: 'dQw4w9WgXcQ',
      approvalStatus: 'pending_review',
      isPublished: false,
      save: async () => {}
    });

    const crossTenantRes = createMockRes();
    await updateLecture(
      {
        params: { id: '507f1f77bcf86cd799439021' },
        body: { title: 'Hacked' },
        user: { uid: 'fac_2', role: 'faculty', collegeId: 'COLLEGE_002' }
      },
      crossTenantRes
    );
    assert.equal(crossTenantRes.statusCode, 403);

    const facultyPublishRes = createMockRes();
    await updateLecture(
      {
        params: { id: '507f1f77bcf86cd799439021' },
        body: { isPublished: true },
        user: { uid: 'fac_1', role: 'faculty', collegeId: 'COLLEGE_001' }
      },
      facultyPublishRes
    );
    assert.equal(facultyPublishRes.statusCode, 403);
  });

  it('5. recordVideoProgress does not mark completed=true on initial open and requires explicitComplete=true', async () => {
    VideoLecture.findById = () => ({
      lean: async () => ({
        _id: '507f1f77bcf86cd799439022',
        institutionId: 'COLLEGE_001',
        youtubeVideoId: 'dQw4w9WgXcQ',
        moduleId: 'anatomy-unit-1',
        durationSeconds: 600
      })
    });
    VideoProgress.findOne = async () => null;
    VideoProgress.findOneAndUpdate = async (_q, update) => update.$set;

    const openRes = createMockRes();
    await recordVideoProgress(
      {
        params: { id: '507f1f77bcf86cd799439022' },
        body: { watchedSeconds: 10, lastPositionSeconds: 10, explicitComplete: false },
        user: { uid: 'stu_1', role: 'student', collegeId: 'COLLEGE_001' }
      },
      openRes
    );
    assert.equal(openRes.statusCode, 200);
    assert.equal(openRes.body.progress.completed, false);

    const doneRes = createMockRes();
    await recordVideoProgress(
      {
        params: { id: '507f1f77bcf86cd799439022' },
        body: { watchedSeconds: 580, lastPositionSeconds: 580, explicitComplete: true },
        user: { uid: 'stu_1', role: 'student', collegeId: 'COLLEGE_001' }
      },
      doneRes
    );
    assert.equal(doneRes.statusCode, 200);
    assert.equal(doneRes.body.progress.completed, true);
  });
});
