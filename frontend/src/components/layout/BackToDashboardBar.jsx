import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Home } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const getRoleDashboardPath = (role) => {
  if (role === 'admin' || role === 'super_admin') return '/admin/dashboard';
  if (role === 'faculty' || role === 'hod' || role === 'principal' || role === 'clinical_instructor') {
    return '/faculty/dashboard';
  }
  return '/dashboard';
};

export const getRoleDashboardLabel = (role) => {
  if (role === 'admin' || role === 'super_admin') return 'Admin Dashboard';
  if (role === 'hod' || role === 'principal') return 'HOD / Faculty Studio';
  if (role === 'faculty' || role === 'clinical_instructor') return 'Faculty Studio';
  return 'Student Workspace';
};

/**
 * Reusable role-aware Back to Dashboard + Breadcrumbs bar for all internal pages.
 * Supports direct URL access, browser refresh, and optional custom back path/label.
 */
export const BackToDashboardBar = ({
  breadcrumbs = [],
  backTo = null,
  backLabel = null,
  rightActions = null
}) => {
  const navigate = useNavigate();
  const { role } = useAuth();

  const fallbackPath = backTo || getRoleDashboardPath(role);
  const fallbackLabel = backLabel || `Back to ${getRoleDashboardLabel(role)}`;

  const handleBack = () => {
    if (backTo) {
      navigate(backTo);
      return;
    }
    navigate(fallbackPath);
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#DCE8EE] hover:border-[#159A91] text-xs font-bold text-[#123B50] hover:text-[#159A91] shadow-xs transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{fallbackLabel}</span>
        </button>

        {breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-[#607D8B]">
            <Link
              to={getRoleDashboardPath(role)}
              className="inline-flex items-center gap-1 hover:text-[#123B50] font-medium transition-colors"
            >
              <Home className="w-3 h-3" />
              <span className="hidden sm:inline">{getRoleDashboardLabel(role)}</span>
            </Link>
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <React.Fragment key={`${crumb.label}-${idx}`}>
                  <ChevronRight className="w-3.5 h-3.5 text-[#90A4AE] shrink-0" />
                  {crumb.to && !isLast ? (
                    <Link
                      to={crumb.to}
                      className="hover:text-[#123B50] font-medium transition-colors truncate max-w-[160px]"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="font-semibold text-[#123B50] truncate max-w-[200px]">
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        )}
      </div>

      {rightActions && <div className="flex flex-wrap items-center gap-2">{rightActions}</div>}
    </div>
  );
};

export default BackToDashboardBar;
