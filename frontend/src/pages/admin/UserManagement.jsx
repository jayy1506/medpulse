import React, { useState, useEffect, useCallback } from 'react';
import Navbar from '../../components/Navbar';
import { apiClient, getApiUrl } from '../../api/client';
import { getSessionToken } from '../../utils/authSession';
import {
  Users, UserPlus, Search, Shield, GraduationCap, Stethoscope, Trash2, CheckCircle,
  Ban, KeyRound, LogOut, Eye, Edit3, RefreshCw, Download, Upload, History, X, Copy, AlertTriangle
} from 'lucide-react';

const STATUS_BADGE = {
  active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  inactive: { label: 'Inactive', cls: 'bg-neutral-100 text-neutral-600 border-neutral-200' },
  suspended: { label: 'Suspended', cls: 'bg-red-50 text-red-700 border-red-200' },
  first_login: { label: 'First Login Pending', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  pw_required: { label: 'Password Change Required', cls: 'bg-orange-50 text-orange-800 border-orange-200' }
};

const SUBJECT_OPTIONS = ['Anatomy', 'Physiology', 'Biochemistry', 'Applied Nutrition', 'EEQB', 'NOVA AI'];

export const UserManagement = () => {
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState({
    totalUsers: 0, students: 0, faculty: 0, activeAccounts: 0, suspendedAccounts: 0, pendingPasswordChanges: 0
  });
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [reconcileModal, setReconcileModal] = useState(null);

  // Query state
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Selection & tabs
  const [selectedIds, setSelectedIds] = useState([]);
  const [activeTab, setActiveTab] = useState('users'); // 'users' | 'audit'
  const [auditLogs, setAuditLogs] = useState([]);

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [profileModal, setProfileModal] = useState(null);
  const [tempCredModal, setTempCredModal] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);

  const [newUser, setNewUser] = useState({
    name: '', username: '', email: '', password: '', role: 'student',
    enrollmentNumber: '', nursingProgram: 'B.Sc. Nursing', batch: '',
    facultyId: '', designation: '', assignedBatches: '',
    department: '', academicYear: '', semester: '',
    permissions: [], allowedSubjects: [...SUBJECT_OPTIONS]
  });
  const [nameManuallyEdited, setNameManuallyEdited] = useState(false);
  const [autofillInfo, setAutofillInfo] = useState(null);
  const [programFilter, setProgramFilter] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [csvText, setCsvText] = useState('');
  const [importPreview, setImportPreview] = useState(null);
  const [importResults, setImportResults] = useState(null);

  const showToast = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 5000);
  };

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '25',
        sortBy,
        sortOrder,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(programFilter.trim() ? { nursingProgram: programFilter.trim() } : {}),
        ...(batchFilter.trim() ? { batch: batchFilter.trim() } : {})
      });
      const res = await apiClient(`/api/users?${qs.toString()}`);
      if (res?.success) {
        setUsers(res.users || []);
        if (res.stats) setStats(res.stats);
        setTotalPages(res.totalPages || 1);
      }
    } catch (err) {
      showToast('error', err.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [page, sortBy, sortOrder, search, roleFilter, statusFilter, programFilter, batchFilter]);

  const fetchAuditLogs = useCallback(async () => {
    try {
      const res = await apiClient('/api/users/audit-logs?limit=100');
      if (res?.success) setAuditLogs(res.logs || []);
    } catch (err) {
      showToast('error', err.message || 'Failed to load audit logs.');
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    if (activeTab === 'audit') fetchAuditLogs();
  }, [activeTab, fetchAuditLogs]);

  const handleReconcile = async (applyFixes = false) => {
    setActionBusy(true);
    try {
      const res = await apiClient('/api/users/reconcile', {
        method: applyFixes ? 'POST' : 'GET',
        ...(applyFixes ? { body: { applyFixes: true } } : {})
      });
      if (res?.success) {
        setReconcileModal(res.report);
        if (applyFixes) {
          setBanner({ type: 'success', text: `Reconciliation complete. ${res.report.fixesApplied?.length || 0} safe fix(es) applied.` });
          await fetchUsers();
        }
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const getDisplayStatus = (u) => {
    const acc = u.accountStatus || (u.isActive === false ? 'inactive' : 'active');
    if (acc === 'suspended') return STATUS_BADGE.suspended;
    if (acc === 'inactive' || u.status === 'disabled') return STATUS_BADGE.inactive;
    if (u.mustChangePassword || u.isDefaultPassword) {
      return u.lastLoginAt ? STATUS_BADGE.pw_required : STATUS_BADGE.first_login;
    }
    return STATUS_BADGE.active;
  };

  const handleEmailAutofill = async (emailVal) => {
    const trimmed = emailVal.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setAutofillInfo(null);
      return;
    }
    try {
      const res = await apiClient('/api/users/autofill-preview', {
        method: 'POST',
        body: JSON.stringify({ email: trimmed })
      });
      if (res?.success && res.preview) {
        setAutofillInfo(res.preview);
        setNewUser((prev) => ({
          ...prev,
          name: !nameManuallyEdited && !prev.name ? res.preview.suggestedName : prev.name,
          username: prev.username || res.preview.suggestedUsername
        }));
      }
    } catch {
      // ignore autofill lookup failure
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setActionBusy(true);
    try {
      const payload = {
        ...newUser,
        name: newUser.name.trim(),
        email: newUser.email.toLowerCase().trim(),
        username: (newUser.username || newUser.email.split('@')[0]).toLowerCase().trim(),
        assignedBatches: typeof newUser.assignedBatches === 'string'
          ? newUser.assignedBatches.split(',').map((b) => b.trim()).filter(Boolean)
          : (newUser.assignedBatches || []),
        ...(newUser.password.trim().length >= 6 ? { password: newUser.password.trim() } : {})
      };
      if (!payload.password) delete payload.password;

      const res = await apiClient('/api/users', { method: 'POST', body: JSON.stringify(payload) });
      if (res?.success) {
        setAddModalOpen(false);
        setNameManuallyEdited(false);
        setAutofillInfo(null);
        setNewUser({
          name: '', username: '', email: '', password: '', role: 'student',
          enrollmentNumber: '', nursingProgram: 'B.Sc. Nursing', batch: '',
          facultyId: '', designation: '', assignedBatches: '',
          department: '', academicYear: '', semester: '',
          permissions: [], allowedSubjects: [...SUBJECT_OPTIONS]
        });
        setTempCredModal({
          title: 'Account Provisioned (First Login Required)',
          email: res.user?.email,
          username: res.user?.username,
          temporaryPassword: res.temporaryPassword,
          expiresAt: res.temporaryPasswordExpiresAt
        });
        fetchUsers();
      }
    } catch (err) {
      showToast('error', err.message || 'Failed to create user.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleUpdateUser = async (e) => {
    e.preventDefault();
    if (!editUser) return;
    setActionBusy(true);
    try {
      const res = await apiClient(`/api/users/${editUser._id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editUser.name,
          username: editUser.username,
          email: editUser.email,
          role: editUser.role,
          department: editUser.department,
          academicYear: editUser.academicYear,
          semester: editUser.semester,
          allowedSubjects: editUser.allowedSubjects || []
        })
      });
      if (res?.success) {
        setEditUser(null);
        showToast('success', res.message || 'User updated.');
        fetchUsers();
      }
    } catch (err) {
      showToast('error', err.message || 'Failed to update user.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenProfile = async (userId) => {
    try {
      const res = await apiClient(`/api/users/${userId}/profile`);
      if (res?.success) setProfileModal(res);
    } catch (err) {
      showToast('error', err.message || 'Failed to load profile.');
    }
  };

  const runConfirmedAction = async () => {
    if (!confirmModal) return;
    setActionBusy(true);
    try {
      const { type, user, nextStatus, bulkAction } = confirmModal;
      if (type === 'reset_password') {
        const res = await apiClient(`/api/users/${user._id}/reset-password`, { method: 'POST' });
        setConfirmModal(null);
        setTempCredModal({
          title: 'Temporary Password Generated (All Sessions Revoked)',
          email: user.email,
          username: user.username,
          temporaryPassword: res.temporaryPassword,
          expiresAt: res.temporaryPasswordExpiresAt
        });
      } else if (type === 'force_pw_change') {
        const res = await apiClient(`/api/users/${user._id}/force-password-change`, { method: 'POST' });
        setConfirmModal(null);
        showToast('success', res.message);
      } else if (type === 'force_logout') {
        const res = await apiClient(`/api/users/${user._id}/force-logout`, { method: 'POST' });
        setConfirmModal(null);
        showToast('success', res.message);
      } else if (type === 'status') {
        const res = await apiClient(`/api/users/${user._id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus })
        });
        setConfirmModal(null);
        showToast('success', res.message);
      } else if (type === 'delete') {
        const res = await apiClient(`/api/users/${user._id}`, { method: 'DELETE' });
        setConfirmModal(null);
        showToast('success', res.message);
      } else if (type === 'bulk') {
        const res = await apiClient('/api/users/bulk-action', {
          method: 'POST',
          body: JSON.stringify({ userIds: selectedIds, action: bulkAction })
        });
        setConfirmModal(null);
        setSelectedIds([]);
        showToast('success', `Bulk action completed: ${res.processed} processed, ${res.skipped?.length || 0} skipped.`);
      }
      fetchUsers();
    } catch (err) {
      setConfirmModal(null);
      showToast('error', err.message || 'Operation failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const token = getSessionToken();
      const res = await fetch(getApiUrl('/api/users/export'), {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'medpulse_users.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast('error', err.message || 'Failed to export CSV.');
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === users.length) setSelectedIds([]);
    else setSelectedIds(users.map((u) => u._id));
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="min-h-screen bg-[#F0F6F8] text-[#263746] pb-16 font-sans">
      <Navbar />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#159A91]">
              Centralized Identity & Access Governance
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-[#123B50]">
              Admin User Management
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'users' ? 'audit' : 'users')}
              className="px-3.5 py-2 bg-white border border-neutral-200 hover:border-[#159A91] text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <History className="w-4 h-4 text-[#159A91]" />
              <span>{activeTab === 'users' ? 'Audit Logs' : 'User Directory'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleReconcile(false)}
              className="px-3.5 py-2 bg-white border border-neutral-200 hover:border-[#159A91] text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-[#159A91]" />
              <span>Reconcile Sync</span>
            </button>
            <button
              type="button"
              onClick={() => setBulkImportOpen(true)}
              className="px-3.5 py-2 bg-white border border-neutral-200 hover:border-[#159A91] text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#159A91]" />
              <span>Import CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 bg-white border border-neutral-200 hover:border-[#159A91] text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#159A91]" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="px-4 py-2 bg-[#123B50] hover:bg-[#159A91] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add User</span>
            </button>
          </div>
        </div>

        {banner && (
          <div className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
            banner.type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}>
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)}><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* Stats Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total Users', val: stats.totalUsers, icon: Users, color: 'text-[#123B50]' },
            { label: 'Students', val: stats.students, icon: GraduationCap, color: 'text-[#159A91]' },
            { label: 'Faculty', val: stats.faculty, icon: Stethoscope, color: 'text-indigo-700' },
            { label: 'Active Accounts', val: stats.activeAccounts, icon: CheckCircle, color: 'text-emerald-700' },
            { label: 'Suspended', val: stats.suspendedAccounts, icon: Ban, color: 'text-red-600' },
            { label: 'Pending Pw Change', val: stats.pendingPasswordChanges, icon: KeyRound, color: 'text-amber-700' }
          ].map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.label} className="bg-white border border-neutral-200 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-bold text-neutral-500">{c.label}</span>
                  <Icon className={`w-4 h-4 ${c.color}`} />
                </div>
                <div className={`text-2xl font-black ${c.color}`}>{c.val}</div>
              </div>
            );
          })}
        </div>

        {activeTab === 'users' ? (
          <div className="bg-white border border-neutral-200 rounded-3xl shadow-sm overflow-hidden">
            {/* Search & Filters */}
            <div className="p-4 border-b border-neutral-200 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setPage(1); setSearch(e.target.value); }}
                  placeholder="Search ID, Enrollment, Faculty ID, name, username, or email..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-neutral-200 rounded-xl focus:outline-none focus:border-[#159A91]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={programFilter}
                  onChange={(e) => { setPage(1); setProgramFilter(e.target.value); }}
                  placeholder="Program"
                  className="w-28 px-2.5 py-2 text-xs border border-neutral-200 rounded-xl bg-white"
                />
                <input
                  type="text"
                  value={batchFilter}
                  onChange={(e) => { setPage(1); setBatchFilter(e.target.value); }}
                  placeholder="Batch"
                  className="w-24 px-2.5 py-2 text-xs border border-neutral-200 rounded-xl bg-white"
                />
                <select
                  value={roleFilter}
                  onChange={(e) => { setPage(1); setRoleFilter(e.target.value); }}
                  className="px-3 py-2 text-xs border border-neutral-200 rounded-xl bg-white"
                >
                  <option value="">All Roles</option>
                  <option value="super_admin">Super Admin</option>
                  <option value="admin">Admin</option>
                  <option value="faculty">Faculty</option>
                  <option value="student">Student</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}
                  className="px-3 py-2 text-xs border border-neutral-200 rounded-xl bg-white"
                >
                  <option value="">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                  <option value="pending_password">Password Change Required</option>
                </select>
                <select
                  value={`${sortBy}:${sortOrder}`}
                  onChange={(e) => {
                    const [f, o] = e.target.value.split(':');
                    setSortBy(f);
                    setSortOrder(o);
                  }}
                  className="px-3 py-2 text-xs border border-neutral-200 rounded-xl bg-white"
                >
                  <option value="createdAt:desc">Newest First</option>
                  <option value="createdAt:asc">Oldest First</option>
                  <option value="name:asc">Name A–Z</option>
                  <option value="lastLoginAt:desc">Recent Login</option>
                </select>
                <button
                  type="button"
                  onClick={fetchUsers}
                  className="p-2 border border-neutral-200 rounded-xl hover:bg-neutral-50 cursor-pointer"
                  title="Refresh"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Bulk Actions Bar */}
            {selectedIds.length > 0 && (
              <div className="px-4 py-2.5 bg-[#E9F5F3] border-b border-[#159A91]/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#123B50]">{selectedIds.length} user(s) selected</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { act: 'activate', label: 'Activate' },
                    { act: 'suspend', label: 'Suspend' },
                    { act: 'force_password_change', label: 'Force Pw Change' },
                    { act: 'force_logout', label: 'Force Logout' },
                    { act: 'delete', label: 'Delete', danger: true }
                  ].map((b) => (
                    <button
                      key={b.act}
                      type="button"
                      onClick={() => setConfirmModal({ type: 'bulk', bulkAction: b.act, title: `Confirm Bulk ${b.label}`, message: `Apply "${b.label}" to ${selectedIds.length} selected user(s)?` })}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                        b.danger ? 'bg-red-600 text-white' : 'bg-white border border-neutral-200 text-[#123B50]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase tracking-wider text-neutral-500">
                  <tr>
                    <th className="p-3"><input type="checkbox" checked={users.length > 0 && selectedIds.length === users.length} onChange={toggleSelectAll} /></th>
                    <th className="p-3">User / ID</th>
                    <th className="p-3">Username & Email</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Department / Academic</th>
                    <th className="p-3">Status & Pw</th>
                    <th className="p-3">Last Login / Created</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {loading ? (
                    <tr><td colSpan="8" className="p-8 text-center text-neutral-500 font-semibold">Loading MongoDB & Redis directory...</td></tr>
                  ) : users.length === 0 ? (
                    <tr><td colSpan="8" className="p-8 text-center text-neutral-500 font-semibold">No matching users found.</td></tr>
                  ) : users.map((u) => {
                    const badge = getDisplayStatus(u);
                    const acc = u.accountStatus || (u.isActive === false ? 'inactive' : 'active');
                    return (
                      <tr key={u._id} className="hover:bg-neutral-50/80">
                        <td className="p-3"><input type="checkbox" checked={selectedIds.includes(u._id)} onChange={() => toggleSelectOne(u._id)} /></td>
                        <td className="p-3">
                          <div className="font-bold text-[#123B50]">{u.name}</div>
                          <div className="text-[10px] font-mono text-neutral-400">{u.userId || u._id}</div>
                          {u.firebaseUid && (
                            <div className="text-[10px] font-mono text-neutral-400 truncate max-w-[160px]" title={u.firebaseUid}>
                              FB: {u.firebaseUid}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-neutral-700">@{u.username || u.email.split('@')[0]}</div>
                          <div className="text-[11px] text-neutral-500">{u.email}</div>
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-full bg-[#123B50]/10 text-[#123B50] font-bold uppercase text-[10px]">
                            {u.role}
                          </span>
                        </td>
                        <td className="p-3 text-neutral-600">
                          <div>{u.department || '—'}</div>
                          <div className="text-[10px] text-neutral-400">
                            {[u.academicYear, u.semester].filter(Boolean).join(' • ') || '—'}
                          </div>
                        </td>
                        <td className="p-3">
                          <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <div className="text-[10px] text-neutral-500 mt-0.5">
                            {u.mustChangePassword || u.isDefaultPassword
                              ? (u.lastLoginAt ? 'Password Change Required' : 'Pending First Login')
                              : (u.passwordChangedAt ? 'Password Changed' : 'Password Set')}
                          </div>
                          <div className={`text-[10px] font-semibold mt-0.5 ${
                            u.syncStatus === 'failed'
                              ? 'text-red-600'
                              : u.syncStatus === 'mongodb_only'
                                ? 'text-amber-600'
                                : 'text-emerald-600'
                          }`}>
                            {u.syncStatus === 'failed'
                              ? 'Synchronization Failed'
                              : u.syncStatus === 'mongodb_only'
                                ? 'MongoDB Only'
                                : 'Synced'}
                          </div>
                        </td>
                        <td className="p-3 text-[11px] text-neutral-500">
                          <div>Login: {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : 'Never'}</div>
                          <div>Pw Chg: {u.passwordChangedAt ? new Date(u.passwordChangedAt).toLocaleDateString() : '—'}</div>
                          <div>Reset: {u.passwordResetAt ? new Date(u.passwordResetAt).toLocaleDateString() : '—'}</div>
                          <div>Created: {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}</div>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center justify-end gap-1">
                            <button type="button" onClick={() => handleOpenProfile(u._id)} title="View Profile" className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-600 cursor-pointer"><Eye className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => setEditUser({ ...u })} title="Edit User" className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-600 cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => setConfirmModal({ type: 'reset_password', user: u, title: 'Reset User Password', message: `Generate a new temporary password for ${userLabel(u)} and force logout from all devices?` })} title="Reset Password" className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-700 cursor-pointer"><KeyRound className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => setConfirmModal({ type: 'force_pw_change', user: u, title: 'Force Password Change', message: `Require ${userLabel(u)} to change their password on next request/login?` })} title="Force Password Change" className="p-1.5 rounded-lg hover:bg-orange-50 text-orange-700 cursor-pointer"><Shield className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => setConfirmModal({ type: 'force_logout', user: u, title: 'Force Logout All Devices', message: `Revoke all active sessions for ${userLabel(u)}?` })} title="Force Logout" className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-700 cursor-pointer"><LogOut className="w-3.5 h-3.5" /></button>
                            {acc === 'active' ? (
                              <button type="button" onClick={() => setConfirmModal({ type: 'status', user: u, nextStatus: 'suspended', title: 'Suspend Account', message: `Suspend ${userLabel(u)} and revoke active sessions?` })} title="Suspend" className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"><Ban className="w-3.5 h-3.5" /></button>
                            ) : (
                              <button type="button" onClick={() => setConfirmModal({ type: 'status', user: u, nextStatus: 'active', title: 'Restore / Activate Account', message: `Activate ${userLabel(u)}?` })} title="Activate" className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-700 cursor-pointer"><CheckCircle className="w-3.5 h-3.5" /></button>
                            )}
                            <button type="button" onClick={() => setConfirmModal({ type: 'delete', user: u, title: 'Permanently Delete User', message: `Permanently delete ${userLabel(u)} from MongoDB and revoke all Redis sessions? This cannot be undone.` })} title="Delete User" className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="p-3 border-t border-neutral-200 flex items-center justify-between text-xs text-neutral-600">
              <span>Page {page} of {totalPages}</span>
              <div className="flex gap-2">
                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 border border-neutral-200 rounded-lg disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 border border-neutral-200 rounded-lg disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        ) : (
          /* Audit Logs View */
          <div className="bg-white border border-neutral-200 rounded-3xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
              <h2 className="font-black text-sm text-[#123B50]">Administrative Audit Trail (Passwords & Tokens Redacted)</h2>
              <button type="button" onClick={fetchAuditLogs} className="text-xs font-bold text-[#159A91] cursor-pointer">Refresh</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                  <tr>
                    <th className="p-3">Time</th>
                    <th className="p-3">Admin</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">Target User</th>
                    <th className="p-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {auditLogs.map((log) => (
                    <tr key={log._id}>
                      <td className="p-3 text-neutral-500">{new Date(log.createdAt).toLocaleString()}</td>
                      <td className="p-3 font-semibold">{log.adminEmail || log.adminId}</td>
                      <td className="p-3"><span className="px-2 py-0.5 bg-neutral-100 rounded-full font-bold text-[10px]">{log.action}</span></td>
                      <td className="p-3">{log.targetEmail || log.targetUserId || '—'}</td>
                      <td className="p-3 font-mono text-[10px] text-neutral-600">{JSON.stringify(log.updatedValues || log.previousValues || {})}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add User Modal */}
      {addModalOpen && (
        <Modal title="Provision New User" onClose={() => { setAddModalOpen(false); setNameManuallyEdited(false); setAutofillInfo(null); }}>
          <form onSubmit={handleCreateUser} className="space-y-3 text-xs max-h-[75vh] overflow-y-auto pr-1">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-full bg-[#123B50] text-white font-black flex items-center justify-center shrink-0">
                {autofillInfo?.initials || (newUser.name ? newUser.name.slice(0, 2).toUpperCase() : 'MP')}
              </div>
              <input
                required
                type="email"
                placeholder="Institutional Email (auto-suggests name & username)"
                value={newUser.email}
                onChange={(e) => {
                  const v = e.target.value;
                  setNewUser({ ...newUser, email: v });
                  handleEmailAutofill(v);
                }}
                className="w-full p-2.5 border border-neutral-200 rounded-xl"
              />
            </div>

            {autofillInfo && (autofillInfo.duplicateInMongo || autofillInfo.duplicateInFirebase) && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-red-700 font-semibold">
                Duplicate account detected ({autofillInfo.duplicateInMongo ? 'MongoDB ' : ''}{autofillInfo.duplicateInFirebase ? 'Firebase' : ''}).
              </div>
            )}

            <input
              required
              placeholder="Full Name"
              value={newUser.name}
              onChange={(e) => {
                setNameManuallyEdited(Boolean(e.target.value.trim()));
                setNewUser({ ...newUser, name: e.target.value });
              }}
              className="w-full p-2.5 border border-neutral-200 rounded-xl"
            />
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="Username (auto-generated)" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className="w-full p-2.5 border border-neutral-200 rounded-xl" />
              <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="w-full p-2.5 border border-neutral-200 rounded-xl">
                <option value="student">Student</option>
                <option value="faculty">Faculty</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
            <input type="text" placeholder="Temporary Password (leave blank for policy default)" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="w-full p-2.5 border border-neutral-200 rounded-xl" />

            {newUser.role === 'student' && (
              <div className="grid grid-cols-2 gap-2 p-2.5 bg-neutral-50 rounded-xl border border-neutral-200">
                <input placeholder="Enrollment Number" value={newUser.enrollmentNumber} onChange={(e) => setNewUser({ ...newUser, enrollmentNumber: e.target.value })} className="w-full p-2 border border-neutral-200 rounded-lg bg-white" />
                <input placeholder="Nursing Program" value={newUser.nursingProgram} onChange={(e) => setNewUser({ ...newUser, nursingProgram: e.target.value })} className="w-full p-2 border border-neutral-200 rounded-lg bg-white" />
                <input placeholder="Academic Year" value={newUser.academicYear} onChange={(e) => setNewUser({ ...newUser, academicYear: e.target.value })} className="w-full p-2 border border-neutral-200 rounded-lg bg-white" />
                <input placeholder="Semester" value={newUser.semester} onChange={(e) => setNewUser({ ...newUser, semester: e.target.value })} className="w-full p-2 border border-neutral-200 rounded-lg bg-white" />
                <input placeholder="Batch (e.g. 2026-A)" value={newUser.batch} onChange={(e) => setNewUser({ ...newUser, batch: e.target.value })} className="col-span-2 w-full p-2 border border-neutral-200 rounded-lg bg-white" />
              </div>
            )}

            {newUser.role === 'faculty' && (
              <div className="grid grid-cols-2 gap-2 p-2.5 bg-neutral-50 rounded-xl border border-neutral-200">
                <input placeholder="Faculty ID" value={newUser.facultyId} onChange={(e) => setNewUser({ ...newUser, facultyId: e.target.value })} className="w-full p-2 border border-neutral-200 rounded-lg bg-white" />
                <input placeholder="Department" value={newUser.department} onChange={(e) => setNewUser({ ...newUser, department: e.target.value })} className="w-full p-2 border border-neutral-200 rounded-lg bg-white" />
                <input placeholder="Designation" value={newUser.designation} onChange={(e) => setNewUser({ ...newUser, designation: e.target.value })} className="w-full p-2 border border-neutral-200 rounded-lg bg-white" />
                <input placeholder="Assigned Batches (comma-separated)" value={newUser.assignedBatches} onChange={(e) => setNewUser({ ...newUser, assignedBatches: e.target.value })} className="w-full p-2 border border-neutral-200 rounded-lg bg-white" />
              </div>
            )}

            <button type="submit" disabled={actionBusy} className="w-full py-2.5 bg-[#123B50] hover:bg-[#159A91] text-white font-bold rounded-xl cursor-pointer">
              {actionBusy ? 'Creating...' : 'Create User & Generate Temporary Password'}
            </button>
          </form>
        </Modal>
      )}

      {/* Edit User Modal */}
      {editUser && (
        <Modal title={`Edit ${editUser.email}`} onClose={() => setEditUser(null)}>
          <form onSubmit={handleUpdateUser} className="space-y-3 text-xs">
            <input required value={editUser.name || ''} onChange={(e) => setEditUser({ ...editUser, name: e.target.value })} placeholder="Full Name" className="w-full p-2.5 border border-neutral-200 rounded-xl" />
            <div className="grid grid-cols-2 gap-2">
              <input value={editUser.username || ''} onChange={(e) => setEditUser({ ...editUser, username: e.target.value })} placeholder="Username" className="w-full p-2.5 border border-neutral-200 rounded-xl" />
              <select value={editUser.role} onChange={(e) => setEditUser({ ...editUser, role: e.target.value })} className="w-full p-2.5 border border-neutral-200 rounded-xl">
                <option value="student">Student</option>
                <option value="faculty">Faculty</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input value={editUser.department || ''} onChange={(e) => setEditUser({ ...editUser, department: e.target.value })} placeholder="Department" className="w-full p-2.5 border border-neutral-200 rounded-xl" />
              <input value={editUser.academicYear || ''} onChange={(e) => setEditUser({ ...editUser, academicYear: e.target.value })} placeholder="Year" className="w-full p-2.5 border border-neutral-200 rounded-xl" />
              <input value={editUser.semester || ''} onChange={(e) => setEditUser({ ...editUser, semester: e.target.value })} placeholder="Semester" className="w-full p-2.5 border border-neutral-200 rounded-xl" />
            </div>
            <div>
              <div className="font-bold text-neutral-600 mb-1">Subject / Module Access</div>
              <div className="flex flex-wrap gap-1.5">
                {SUBJECT_OPTIONS.map((subj) => {
                  const active = (editUser.allowedSubjects || []).includes(subj);
                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => {
                        const list = editUser.allowedSubjects || [];
                        setEditUser({
                          ...editUser,
                          allowedSubjects: active ? list.filter((s) => s !== subj) : [...list, subj]
                        });
                      }}
                      className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${active ? 'bg-[#159A91] text-white border-[#159A91]' : 'bg-white border-neutral-200 text-neutral-600'}`}
                    >
                      {subj}
                    </button>
                  );
                })}
              </div>
            </div>
            <button type="submit" disabled={actionBusy} className="w-full py-2.5 bg-[#123B50] hover:bg-[#159A91] text-white font-bold rounded-xl cursor-pointer">
              {actionBusy ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </Modal>
      )}

      {/* Smart Bulk Import Modal (CSV & XLSX with Editable Preview) */}
      {bulkImportOpen && (
        <Modal title="Smart Bulk Import (CSV & XLSX)" onClose={() => { setBulkImportOpen(false); setImportPreview(null); setImportResults(null); }}>
          <div className="space-y-3 text-xs max-h-[75vh] overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-neutral-600">Upload <code>.csv</code> or <code>.xlsx</code>, or paste CSV rows below.</p>
              <button
                type="button"
                onClick={() => {
                  const sample = 'name,email,role,enrollmentNumber,nursingProgram,academicYear,semester,batch\nAnita Sharma,anita.sharma@medpulse.edu,student,NUR2026-01,B.Sc. Nursing,1st Year,Sem 1,2026-A';
                  const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(blob);
                  a.download = 'medpulse_import_template.csv';
                  a.click();
                }}
                className="text-[#159A91] font-bold underline cursor-pointer"
              >
                Download Sample Template
              </button>
            </div>

            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setActionBusy(true);
                try {
                  if (file.name.toLowerCase().endsWith('.xlsx')) {
                    const buf = await file.arrayBuffer();
                    const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
                    const res = await apiClient('/api/users/bulk-import/preview', {
                      method: 'POST',
                      body: JSON.stringify({ fileBase64: b64, filename: file.name })
                    });
                    if (res?.success) setImportPreview(res);
                  } else {
                    const txt = await file.text();
                    setCsvText(txt);
                    const res = await apiClient('/api/users/bulk-import/preview', {
                      method: 'POST',
                      body: JSON.stringify({ csvContent: txt, filename: file.name })
                    });
                    if (res?.success) setImportPreview(res);
                  }
                } finally {
                  setActionBusy(false);
                }
              }}
              className="w-full p-2 border border-dashed border-neutral-300 rounded-xl bg-neutral-50"
            />

            <textarea rows={4} value={csvText} onChange={(e) => setCsvText(e.target.value)} placeholder="name,email,role&#10;Jane Doe,jane@college.edu,student" className="w-full p-2.5 border border-neutral-200 rounded-xl font-mono" />

            <div className="flex gap-2">
              <button
                type="button"
                disabled={actionBusy || !csvText.trim()}
                onClick={async () => {
                  setActionBusy(true);
                  try {
                    const res = await apiClient('/api/users/bulk-import/preview', {
                      method: 'POST',
                      body: JSON.stringify({ csvContent: csvText })
                    });
                    if (res?.success) setImportPreview(res);
                  } finally {
                    setActionBusy(false);
                  }
                }}
                className="flex-1 py-2 bg-white border border-[#123B50] text-[#123B50] font-bold rounded-xl cursor-pointer disabled:opacity-50"
              >
                Preview &amp; Validate
              </button>
              <button
                type="button"
                disabled={actionBusy || (!importPreview && !csvText.trim())}
                onClick={async () => {
                  setActionBusy(true);
                  try {
                    const validUsers = importPreview ? importPreview.rows.filter((r) => r.valid) : null;
                    const res = await apiClient('/api/users/bulk-import', {
                      method: 'POST',
                      body: JSON.stringify(validUsers ? { users: validUsers } : { csvContent: csvText })
                    });
                    setImportResults(res);
                    if (res?.importedCount > 0) fetchUsers();
                  } finally {
                    setActionBusy(false);
                  }
                }}
                className="flex-1 py-2 bg-[#123B50] text-white font-bold rounded-xl cursor-pointer disabled:opacity-50"
              >
                {actionBusy ? 'Importing...' : `Confirm Import${importPreview ? ` (${importPreview.validCount} valid)` : ''}`}
              </button>
            </div>

            {importPreview && (
              <div className="border border-neutral-200 rounded-xl overflow-hidden">
                <div className="p-2 bg-neutral-50 font-bold flex justify-between">
                  <span>Preview: {importPreview.validCount} valid / {importPreview.errorCount} errors</span>
                </div>
                <div className="max-h-40 overflow-y-auto divide-y divide-neutral-100">
                  {importPreview.rows.map((r, i) => (
                    <div key={i} className={`p-2 flex items-center justify-between gap-2 ${r.valid ? '' : 'bg-red-50 text-red-700'}`}>
                      <div className="truncate">
                        <span className="font-bold">{r.name}</span> ({r.email}) &bull; {r.role}
                      </div>
                      <span className="text-[10px] font-bold shrink-0">{r.valid ? 'OK' : r.errors.join('; ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {importResults && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                <div className="font-bold">Imported: {importResults.importedCount || 0} | Failed: {importResults.failedCount || 0}</div>
                {importResults.errors?.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const errCsv = ['row,email,reason', ...importResults.errors.map((e) => `${e.row},"${e.email}","${e.reason}"`)].join('\n');
                      const blob = new Blob([errCsv], { type: 'text/csv;charset=utf-8;' });
                      const a = document.createElement('a');
                      a.href = URL.createObjectURL(blob);
                      a.download = 'medpulse_failed_imports.csv';
                      a.click();
                    }}
                    className="underline font-bold cursor-pointer"
                  >
                    Download Failed Records Report
                  </button>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* One-Time Temporary Credential Modal */}
      {tempCredModal && (
        <Modal title={tempCredModal.title} onClose={() => setTempCredModal(null)}>
          <div className="space-y-3 text-xs">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900">
              Share this temporary password securely. It is hashed in MongoDB and will <strong>never be shown again</strong>.
            </div>
            <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-xl space-y-1 font-mono">
              <div>Email: {tempCredModal.email}</div>
              <div>Username: {tempCredModal.username}</div>
              <div className="flex items-center justify-between pt-1">
                <span className="font-bold text-sm text-[#123B50]">Temp Password: {tempCredModal.temporaryPassword}</span>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(tempCredModal.temporaryPassword)}
                  className="px-2 py-1 bg-white border border-neutral-200 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
              </div>
            </div>
            <button type="button" onClick={() => setTempCredModal(null)} className="w-full py-2.5 bg-[#123B50] text-white font-bold rounded-xl cursor-pointer">Done</button>
          </div>
        </Modal>
      )}

      {/* User Profile & Progress Modal */}
      {profileModal && (
        <Modal title={`Profile: ${profileModal.user?.name}`} onClose={() => setProfileModal(null)}>
          <div className="space-y-3 text-xs max-h-[70vh] overflow-y-auto">
            <div className="grid grid-cols-2 gap-2 p-3 bg-neutral-50 rounded-xl">
              <div><strong>User ID:</strong> {profileModal.user?.userId || profileModal.user?._id}</div>
              <div><strong>Role:</strong> {profileModal.user?.role}</div>
              <div><strong>Email:</strong> {profileModal.user?.email}</div>
              <div><strong>Status:</strong> {profileModal.user?.accountStatus || profileModal.user?.status}</div>
            </div>
            <div>
              <h4 className="font-bold text-[#123B50] mb-1">Academic Progress ({profileModal.academicProgress?.progress?.length || 0} records, {profileModal.academicProgress?.attempts?.length || 0} quiz attempts)</h4>
              {(profileModal.academicProgress?.attempts || []).slice(0, 5).map((a) => (
                <div key={a._id} className="p-2 border border-neutral-100 rounded-lg flex justify-between">
                  <span>{a.scopeName || 'Assessment'}</span>
                  <span className="font-bold">{a.percentage ?? a.score}%</span>
                </div>
              ))}
            </div>
            <div>
              <h4 className="font-bold text-[#123B50] mb-1">Recent Activity & Audit Trail</h4>
              {(profileModal.activityHistory?.auditLogs || []).slice(0, 5).map((l) => (
                <div key={l._id} className="p-2 border border-neutral-100 rounded-lg flex justify-between">
                  <span>{l.action}</span>
                  <span className="text-neutral-400">{new Date(l.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* Confirmation Dialog */}
      {confirmModal && (
        <Modal title={confirmModal.title} onClose={() => setConfirmModal(null)}>
          <div className="space-y-4 text-xs">
            <div className="flex items-start gap-2.5 text-neutral-700">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <p>{confirmModal.message}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmModal(null)} className="px-4 py-2 border border-neutral-200 rounded-xl font-bold cursor-pointer">Cancel</button>
              <button type="button" disabled={actionBusy} onClick={runConfirmedAction} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold cursor-pointer">
                {actionBusy ? 'Processing...' : 'Confirm'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {reconcileModal && (
        <Modal title={`User Reconciliation Report (${reconcileModal.mode})`} onClose={() => setReconcileModal(null)}>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
                <span className="text-neutral-500 block">MongoDB Users</span>
                <span className="font-black text-base text-[#123B50]">{reconcileModal.totals?.mongoUsers ?? 0}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200">
                <span className="text-neutral-500 block">Firebase Users</span>
                <span className="font-black text-base text-[#123B50]">
                  {reconcileModal.firebaseConfigured ? (reconcileModal.totals?.firebaseUsers ?? 0) : 'Not Configured'}
                </span>
              </div>
            </div>
            <ul className="space-y-1 text-neutral-700 bg-neutral-50 p-3 rounded-xl border border-neutral-200">
              <li>Duplicate Emails: <strong>{reconcileModal.issues?.duplicateEmails?.length ?? 0}</strong></li>
              <li>Mongo Missing in Firebase: <strong>{reconcileModal.issues?.mongoMissingFirebase?.length ?? 0}</strong></li>
              <li>Firebase Missing in Mongo: <strong>{reconcileModal.issues?.firebaseMissingMongo?.length ?? 0}</strong></li>
              <li>UID Mismatches: <strong>{reconcileModal.issues?.uidMismatches?.length ?? 0}</strong></li>
              <li>Inconsistent Password Flags: <strong>{reconcileModal.issues?.inconsistentPasswordFlags?.length ?? 0}</strong></li>
              <li>Stale Redis Profiles: <strong>{reconcileModal.issues?.staleRedisProfiles?.length ?? 0}</strong></li>
            </ul>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReconcileModal(null)} className="px-4 py-2 border border-neutral-200 rounded-xl font-bold cursor-pointer">Close</button>
              <button type="button" disabled={actionBusy} onClick={() => handleReconcile(true)} className="px-4 py-2 bg-[#159A91] hover:bg-[#123B50] text-white rounded-xl font-bold cursor-pointer">
                {actionBusy ? 'Applying...' : 'Apply Safe Fixes'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

const userLabel = (u) => `${u.name} (${u.email})`;

const Modal = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
    <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-neutral-200">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-black text-[#123B50]">{title}</h3>
        <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-neutral-100 cursor-pointer"><X className="w-4 h-4" /></button>
      </div>
      {children}
    </div>
  </div>
);

export default UserManagement;
