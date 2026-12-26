import zlib from 'zlib';
import mongoose from 'mongoose';
import { User } from '../models/User.js';

/**
 * Derive a clean capitalized Full Name from an email address.
 * Strips numeric suffixes and treats '.', '_', '-' as word separators.
 */
export const suggestNameFromEmail = (email = '') => {
  const localPart = String(email).split('@')[0] || '';
  const cleaned = localPart
    .replace(/\d+$/g, '')
    .replace(/[._-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

export const generateAvatarInitials = (name = '', email = '') => {
  const source = String(name || suggestNameFromEmail(email) || email.split('@')[0] || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
};

export const sanitizeUsernameBase = (emailOrName = '') => {
  const base = String(emailOrName).includes('@')
    ? String(emailOrName).split('@')[0]
    : String(emailOrName);
  const clean = base.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24);
  return clean || 'medpulseuser';
};

export const generateUniqueUsername = async (emailOrName = '', takenSet = null) => {
  const base = sanitizeUsernameBase(emailOrName);
  let candidate = base;
  let suffix = 1;
  while (true) {
    if (takenSet && takenSet.has(candidate)) {
      candidate = `${base}${suffix++}`;
      continue;
    }
    let exists = null;
    if (mongoose.connection.readyState === 1) {
      try {
        exists = await User.findOne({ username: candidate }).select('_id').lean();
      } catch {
        exists = null;
      }
    }
    if (!exists) return candidate;
    candidate = `${base}${suffix++}`;
  }
};

const extractZipEntries = (buf) => {
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const method = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const fileName = buf.toString('utf8', nameStart, nameStart + nameLen);
    const compData = buf.subarray(dataStart, dataStart + compSize);
    if (method === 0) {
      entries.set(fileName, compData.toString('utf8'));
    } else if (method === 8) {
      try {
        entries.set(fileName, zlib.inflateRawSync(compData).toString('utf8'));
      } catch {
        // skip unreadable entry
      }
    }
    offset = dataStart + compSize;
  }
  return entries;
};

const decodeXmlEntities = (s = '') =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

const colLettersToIndex = (letters = '') => {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
};

export const parseXlsxRows = (buffer) => {
  const entries = extractZipEntries(buffer);
  const sheetXml = entries.get('xl/worksheets/sheet1.xml');
  if (!sheetXml) {
    throw new Error('Invalid XLSX file: xl/worksheets/sheet1.xml not found.');
  }

  const sharedStrings = [];
  const ssXml = entries.get('xl/sharedStrings.xml') || '';
  const siMatches = ssXml.match(/<si[\s\S]*?<\/si>/g) || [];
  for (const si of siMatches) {
    const tParts = Array.from(si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((m) => decodeXmlEntities(m[1]));
    sharedStrings.push(tParts.join(''));
  }

  const rows = [];
  const rowMatches = sheetXml.match(/<row[\s\S]*?<\/row>/g) || [];
  for (const rowXml of rowMatches) {
    const rowArr = [];
    const cellMatches = rowXml.match(/<c\b[\s\S]*?<\/c>/g) || [];
    for (const cell of cellMatches) {
      const refMatch = cell.match(/\br="([A-Z]+)\d+"/);
      const typeMatch = cell.match(/\bt="([^"]+)"/);
      const vMatch = cell.match(/<v>([\s\S]*?)<\/v>/);
      const inlineMatch = cell.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>[\s\S]*?<\/is>/);
      const colIdx = refMatch ? colLettersToIndex(refMatch[1]) : rowArr.length;
      let val = '';
      if (typeMatch?.[1] === 's' && vMatch) {
        val = sharedStrings[Number(vMatch[1])] ?? '';
      } else if (typeMatch?.[1] === 'inlineStr' && inlineMatch) {
        val = decodeXmlEntities(inlineMatch[1]);
      } else if (vMatch) {
        val = decodeXmlEntities(vMatch[1]);
      }
      rowArr[colIdx] = String(val).trim();
    }
    if (rowArr.some((cell) => cell !== undefined && cell !== '')) {
      rows.push(rowArr.map((c) => c ?? ''));
    }
  }
  return rows;
};

const HEADER_ALIASES = {
  name: ['name', 'fullname', 'full_name', 'studentname', 'facultyname'],
  email: ['email', 'emailaddress', 'institutionalemail', 'mail'],
  role: ['role', 'usertype', 'type'],
  username: ['username', 'user', 'login'],
  enrollmentNumber: ['enrollmentnumber', 'enrollment', 'rollno', 'rollnumber', 'regno'],
  nursingProgram: ['nursingprogram', 'program', 'course'],
  academicYear: ['academicyear', 'year'],
  semester: ['semester', 'sem'],
  batch: ['batch', 'cohort'],
  facultyId: ['facultyid', 'empid', 'employeeid', 'staffid'],
  designation: ['designation', 'title'],
  department: ['department', 'dept'],
  collegeId: ['collegeid', 'college'],
  password: ['password', 'temppassword', 'initialpassword']
};

export const mapSpreadsheetColumns = (headerRow = []) => {
  const mapping = {};
  headerRow.forEach((rawHeader, idx) => {
    const norm = String(rawHeader || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(norm) && mapping[field] === undefined) {
        mapping[field] = idx;
      }
    }
  });
  return mapping;
};

export const parseCsvRows = (csvText = '') => {
  return String(csvText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(',').map((c) => c.trim().replace(/^["']|["']$/g, '')));
};
