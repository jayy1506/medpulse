import React from 'react';
import StudentAssessmentAuditView from '../../components/faculty/StudentAssessmentAuditView';

export const FacultyResults = () => {
  return (
    <StudentAssessmentAuditView
      badgeLabel="INC CBME Continuous Internal Assessment Dashboard"
      title="Student Assessment Records & Audit"
      subtitle="Authoritative enrolled student roster with course completion percentages, assessment attempts, and academic status."
      breadcrumbLabel="Student Assessment Records & Audit"
    />
  );
};

export default FacultyResults;
