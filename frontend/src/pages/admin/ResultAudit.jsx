import React from 'react';
import StudentAssessmentAuditView from '../../components/faculty/StudentAssessmentAuditView';

export const ResultAudit = () => {
  return (
    <StudentAssessmentAuditView
      badgeLabel="Institutional Accreditation & Compliance Audit"
      title="Institutional Assessment & Result Audit"
      subtitle="Authoritative institution-scoped student roster, completion metrics, and verified assessment submissions."
      breadcrumbLabel="Assessment & Result Audit"
    />
  );
};

export default ResultAudit;
