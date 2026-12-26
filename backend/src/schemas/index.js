import { z } from 'zod';

// ================= Auth Schemas =================
export const loginSchema = z.object({
  email: z.string().trim().email({ message: 'A valid email address is required.' }),
  password: z.string().min(1, { message: 'Password is required.' })
});

export const signupSchema = z.object({
  name: z.string().trim().min(2, { message: 'Name must be at least 2 characters.' }),
  email: z.string().trim().email({ message: 'A valid email address is required.' }),
  password: z.string().min(6, { message: 'Password must be at least 6 characters.' }).optional(),
  role: z.enum(['student', 'faculty', 'admin']).optional().default('student'),
  collegeId: z.string().trim().optional().default('COLLEGE_001'),
  firebaseUid: z.string().trim().optional()
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, { message: 'Current or temporary password is required.' }),
  newPassword: z
    .string()
    .min(8, { message: 'New password must be at least 8 characters long.' })
    .regex(/[A-Z]/, { message: 'New password must contain at least one uppercase letter.' })
    .regex(/[a-z]/, { message: 'New password must contain at least one lowercase letter.' })
    .regex(/[0-9!@#$%^&*(),.?":{}|<>_\-]/, { message: 'New password must contain at least one number or special character.' })
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email({ message: 'A valid email address is required.' })
});

export const resetPasswordTokenSchema = z.object({
  token: z.string().trim().min(16, { message: 'Valid reset token is required.' }),
  newPassword: z
    .string()
    .min(8, { message: 'New password must be at least 8 characters long.' })
    .regex(/[A-Z]/, { message: 'New password must contain at least one uppercase letter.' })
    .regex(/[a-z]/, { message: 'New password must contain at least one lowercase letter.' })
    .regex(/[0-9!@#$%^&*(),.?":{}|<>_\-]/, { message: 'New password must contain at least one number or special character.' })
});

// ================= RAG Schemas =================
export const ragQuerySchema = z.object({
  chapterId: z.string().trim().min(1, { message: 'chapterId is required.' }),
  query: z.string().trim().min(2, { message: 'Query must be at least 2 characters.' }).max(1500, { message: 'Query cannot exceed 1500 characters.' }),
  mode: z.enum(['default', 'simple', 'quiz', 'case']).optional().default('default')
});

// ================= User Management Schemas =================
export const createUserSchema = z.object({
  name: z.string().trim().min(2, { message: 'Name must be at least 2 characters.' }),
  username: z.string().trim().min(2).optional(),
  email: z.string().trim().email({ message: 'A valid email address is required.' }),
  password: z.string().min(6, { message: 'Password must be at least 6 characters.' }).optional(),
  role: z.enum(['super_admin', 'admin', 'principal', 'hod', 'faculty', 'clinical_instructor', 'student'], {
    errorMap: () => ({ message: 'Role must be super_admin, admin, principal, hod, faculty, clinical_instructor, or student.' })
  }),
  department: z.string().trim().optional().default(''),
  nursingProgram: z.string().trim().optional().default(''),
  enrollmentNumber: z.string().trim().optional(),
  batch: z.string().trim().optional().default(''),
  facultyId: z.string().trim().optional(),
  designation: z.string().trim().optional().default(''),
  assignedBatches: z.array(z.string()).optional().default([]),
  academicYear: z.string().trim().optional().default(''),
  semester: z.string().trim().optional().default(''),
  permissions: z.array(z.string()).optional().default([]),
  allowedSubjects: z.array(z.string()).optional().default([]),
  collegeId: z.string().trim().optional().default('COLLEGE_001'),
  firebaseUid: z.string().trim().optional()
});

export const updateUserStatusSchema = z.object({
  status: z.enum(['active', 'inactive', 'suspended', 'disabled'], {
    errorMap: () => ({ message: 'Status must be active, inactive, suspended, or disabled.' })
  })
});
