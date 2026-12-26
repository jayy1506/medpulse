/**
 * Authoritative 7-Role MedPulse RBAC Permission Matrix
 * Roles:
 *  - super_admin: Platform Super Administrator (cross-tenant)
 *  - admin: Institution Administrator
 *  - principal: Principal (institutional oversight, analytics, curriculum approval, read-only users/audit)
 *  - hod: Head of Department (department/subject oversight, curriculum approval, cohort analytics)
 *  - faculty: Faculty (curriculum authoring, assessments, cohort analytics, clinical verification)
 *  - clinical_instructor: Clinical Instructor (clinical postings, logbook verification, skills passport)
 *  - student: Student (learning, assessments, own clinical logbook, Nova AI)
 */

export const ALL_ROLES = [
  'super_admin',
  'admin',
  'principal',
  'hod',
  'faculty',
  'clinical_instructor',
  'student'
];

export const ROLE_PERMISSIONS = {
  super_admin: ['*'],
  admin: [
    'users:read',
    'users:write',
    'users:delete',
    'users:reset_password',
    'users:export',
    'institutions:read_own',
    'institutions:update_own',
    'curriculum:read',
    'curriculum:author',
    'curriculum:publish',
    'assessments:read',
    'assessments:author',
    'assessments:attempt',
    'analytics:self',
    'analytics:cohort',
    'analytics:institutional',
    'clinical:read',
    'clinical:verify',
    'clinical:create_own',
    'audit:read',
    'nova:chat'
  ],
  principal: [
    'users:read',
    'institutions:read_own',
    'curriculum:read',
    'curriculum:publish',
    'assessments:read',
    'analytics:self',
    'analytics:cohort',
    'analytics:institutional',
    'clinical:read',
    'clinical:verify',
    'audit:read',
    'nova:chat'
  ],
  hod: [
    'users:read',
    'curriculum:read',
    'curriculum:author',
    'curriculum:publish',
    'assessments:read',
    'assessments:author',
    'analytics:self',
    'analytics:cohort',
    'analytics:institutional',
    'clinical:read',
    'clinical:verify',
    'nova:chat'
  ],
  faculty: [
    'curriculum:read',
    'curriculum:author',
    'assessments:read',
    'assessments:author',
    'analytics:self',
    'analytics:cohort',
    'analytics:institutional',
    'clinical:read',
    'clinical:verify',
    'nova:chat'
  ],
  clinical_instructor: [
    'curriculum:read',
    'analytics:self',
    'clinical:read',
    'clinical:verify',
    'nova:chat'
  ],
  student: [
    'curriculum:read',
    'assessments:attempt',
    'analytics:self',
    'clinical:read_own',
    'clinical:create_own',
    'nova:chat'
  ]
};

export const getRolePermissions = (role) => {
  return ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.student;
};

export const hasPermission = (role, requiredPermission, explicitUserPermissions = []) => {
  if (!role) return false;
  const basePerms = getRolePermissions(role);
  if (basePerms.includes('*')) return true;
  if (basePerms.includes(requiredPermission)) return true;
  if (Array.isArray(explicitUserPermissions) && explicitUserPermissions.includes(requiredPermission)) {
    return true;
  }
  return false;
};
