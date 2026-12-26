const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export const extractYouTubeVideoId = (input = '') => {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (YOUTUBE_ID_REGEX.test(raw)) return raw;

  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return YOUTUBE_ID_REGEX.test(id || '') ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const vParam = parsed.searchParams.get('v');
      if (YOUTUBE_ID_REGEX.test(vParam || '')) return vParam;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (['embed', 'shorts', 'live'].includes(parts[0]) && YOUTUBE_ID_REGEX.test(parts[1] || '')) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
};

export const parseIsoDuration = (iso = '') => {
  const match = String(iso || '').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return { seconds: 0, formatted: '' };
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  const totalSeconds = hours * 3600 + minutes * 60 + seconds;
  const pad = (n) => String(n).padStart(2, '0');
  const formatted = hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
  return { seconds: totalSeconds, formatted };
};

/**
 * Verifies a YouTube video via YouTube Data API v3 when YOUTUBE_API_KEY is configured,
 * or falls back to official YouTube oEmbed when API key is absent.
 * Never fabricates metadata or bypasses playback/embedding restrictions.
 */
export const verifyYouTubeVideo = async (urlOrId, { fetchImpl = fetch } = {}) => {
  const videoId = extractYouTubeVideoId(urlOrId);
  if (!videoId) {
    return {
      valid: false,
      verificationStatus: 'unavailable',
      error: 'Invalid YouTube URL or 11-character video ID.'
    };
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (apiKey) {
    try {
      const endpoint = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`;
      const resp = await fetchImpl(endpoint, { signal: AbortSignal.timeout(8000) });

      if (resp.status === 403 || resp.status === 429) {
        return {
          valid: false,
          videoId,
          originalUrl: canonicalUrl,
          verificationStatus: 'quota_exceeded',
          verificationNote: `YouTube Data API returned HTTP ${resp.status}`,
          lastVerifiedAt: new Date()
        };
      }

      if (!resp.ok) {
        return {
          valid: false,
          videoId,
          originalUrl: canonicalUrl,
          verificationStatus: 'pending_verification',
          verificationNote: `YouTube Data API HTTP ${resp.status}`,
          lastVerifiedAt: new Date()
        };
      }

      const data = await resp.json();
      const item = Array.isArray(data?.items) ? data.items[0] : null;
      if (!item) {
        return {
          valid: false,
          videoId,
          originalUrl: canonicalUrl,
          verificationStatus: 'unavailable',
          verificationNote: 'Video deleted or private',
          lastVerifiedAt: new Date()
        };
      }

      if (item.status?.privacyStatus !== 'public') {
        return {
          valid: false,
          videoId,
          originalUrl: canonicalUrl,
          verificationStatus: 'unavailable',
          verificationNote: `Privacy status: ${item.status?.privacyStatus || 'restricted'}`,
          lastVerifiedAt: new Date()
        };
      }

      if (item.status?.embeddable === false) {
        return {
          valid: false,
          videoId,
          originalUrl: canonicalUrl,
          verificationStatus: 'embed_disabled',
          verificationNote: 'Owner disabled embedding for this video',
          lastVerifiedAt: new Date()
        };
      }

      const { seconds, formatted } = parseIsoDuration(item.contentDetails?.duration);
      const thumbs = item.snippet?.thumbnails || {};
      const thumbnailUrl = thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || '';
      const rawLang = String(item.snippet?.defaultAudioLanguage || item.snippet?.defaultLanguage || 'en').toLowerCase();
      const language = rawLang.startsWith('hi') ? 'hi' : rawLang.startsWith('en') ? 'en' : 'other';

      return {
        valid: true,
        videoId,
        originalUrl: canonicalUrl,
        title: item.snippet?.title || '',
        channel: item.snippet?.channelTitle || '',
        duration: formatted,
        durationSeconds: seconds,
        thumbnailUrl,
        language,
        verificationStatus: 'verified',
        verificationNote: 'Verified via YouTube Data API v3',
        lastVerifiedAt: new Date()
      };
    } catch (err) {
      return {
        valid: false,
        videoId,
        originalUrl: canonicalUrl,
        verificationStatus: 'pending_verification',
        verificationNote: `Verification request failed: ${err.message}`,
        lastVerifiedAt: new Date()
      };
    }
  }

  // Official YouTube oEmbed fallback when YOUTUBE_API_KEY is not configured
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
    const resp = await fetchImpl(oembedUrl, { signal: AbortSignal.timeout(6000) });
    if (resp.status === 401 || resp.status === 403) {
      return {
        valid: false,
        videoId,
        originalUrl: canonicalUrl,
        verificationStatus: 'embed_disabled',
        verificationNote: 'Embedding restricted by video owner (oEmbed)',
        lastVerifiedAt: new Date()
      };
    }
    if (resp.status === 404) {
      return {
        valid: false,
        videoId,
        originalUrl: canonicalUrl,
        verificationStatus: 'unavailable',
        verificationNote: 'Video unavailable or private (oEmbed 404)',
        lastVerifiedAt: new Date()
      };
    }
    if (!resp.ok) {
      return {
        valid: false,
        videoId,
        originalUrl: canonicalUrl,
        verificationStatus: 'pending_verification',
        verificationNote: `oEmbed HTTP ${resp.status}`,
        lastVerifiedAt: new Date()
      };
    }
    const meta = await resp.json();
    return {
      valid: true,
      videoId,
      originalUrl: canonicalUrl,
      title: meta.title || '',
      channel: meta.author_name || '',
      duration: '',
      durationSeconds: 0,
      thumbnailUrl: meta.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      language: 'en',
      verificationStatus: 'verified',
      verificationNote: 'Verified via YouTube oEmbed (YOUTUBE_API_KEY not configured for duration)',
      lastVerifiedAt: new Date()
    };
  } catch (err) {
    return {
      valid: false,
      videoId,
      originalUrl: canonicalUrl,
      verificationStatus: 'pending_verification',
      verificationNote: `Offline or unreachable (${err.message}); YOUTUBE_API_KEY not configured`,
      lastVerifiedAt: new Date()
    };
  }
};
