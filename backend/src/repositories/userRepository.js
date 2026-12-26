import mongoose from 'mongoose';
import { User } from '../models/User.js';

export const USER_SAFE_FIELDS =
  'userId firebaseUid name username email role department nursingProgram enrollmentNumber batch academicYear semester allowedSubjects collegeId accountStatus isActive lastLoginAt createdAt';

export const findCallerAssignmentScope = async (reqUser) => {
  const callerDoc = await User.findOne({
    $or: [
      { firebaseUid: reqUser.uid },
      { userId: reqUser.uid },
      ...(reqUser.email ? [{ email: String(reqUser.email).toLowerCase() }] : [])
    ]
  })
    .select('allowedSubjects department')
    .lean();

  return {
    allowedSubjects: Array.isArray(callerDoc?.allowedSubjects)
      ? callerDoc.allowedSubjects.filter(Boolean)
      : [],
    department: callerDoc?.department || ''
  };
};

export const findEnrolledStudents = async (query) => {
  return User.find(query)
    .select(USER_SAFE_FIELDS)
    .sort({ createdAt: -1 })
    .lean();
};

export const findStudentByAnyIdentifier = async (rawId) => {
  const orConds = [
    { firebaseUid: rawId },
    { userId: rawId },
    { email: String(rawId).toLowerCase() }
  ];
  if (mongoose.Types.ObjectId.isValid(rawId)) {
    orConds.unshift({ _id: rawId });
  }
  return User.findOne({ $or: orConds, role: 'student' }).select('-password').lean();
};
