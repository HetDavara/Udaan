import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { QrCode, Users, Plus, Trash2, X, CheckCircle2, Ticket, Crown } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import QrPassModal from '../components/QrPassModal';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import Toast from '../components/Toast';

export default function MyRegistrationsPage() {
  const { user } = useAuth();
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [qrReg, setQrReg] = useState(null);
  const [teamEditReg, setTeamEditReg] = useState(null);
  const [teamMembers, setTeamMembers] = useState([]);
  const [teamName, setTeamName] = useState('');
  const [teamError, setTeamError] = useState('');
  const [toast, setToast] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/registrations/my');
      setRegistrations(res.data.registrations || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const handleCancel = async (id) => {
    if (!window.confirm('Cancel this registration?')) return;
    try {
      await api.delete(`/registrations/${id}`);
      showToast('Registration cancelled');
      load();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to cancel');
    }
  };

  const openTeamEditor = (reg) => {
    setTeamEditReg(reg);
    setTeamName(reg.teamName || '');
    setTeamMembers(
      (reg.teamMembers || []).map((m) => ({
        name: m.user?.name || m.name || '',
        email: m.user?.email || m.email || '',
        phone: m.user?.phone || m.phone || '',
        role: m.role || 'Member',
      }))
    );
    setTeamError('');
  };

  const saveTeam = async (e) => {
    e.preventDefault();
    setTeamError('');
    try {
      await api.put(`/registrations/${teamEditReg._id}/team`, {
        teamName,
        teamMembers,
      });
      showToast('Team updated');
      setTeamEditReg(null);
      load();
    } catch (err) {
      setTeamError(err.response?.data?.message || 'Could not update team');
    }
  };

  return (
    <div className="space-y-6">
      <Toast message={toast} />

      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">My Passes &amp; Registrations</h1>
        <p className="text-sm text-slate-500">
          Manage your UDAAN event registrations, teams, and QR entry passes.
        </p>
      </div>

      {loading ? (
        <div className="h-40 bg-white rounded-2xl border border-slate-200 animate-pulse" />
      ) : registrations.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="No event registrations yet"
          description="Explore upcoming UDAAN events and register solo or with your team."
          action={
            <Link
              to="/events"
              className="inline-block px-4 py-2 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600"
            >
              Explore Events
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {registrations.map((reg) => {
            const leaderId = String(reg.user?._id || reg.user || '');
            const isLeader =
              reg.myTeamRole === 'leader' || (user?.id && leaderId === String(user.id));
            const canManageTeam = isLeader || user?.role === 'admin';
            const leaderName = reg.user?.name || 'Team Leader';
            const leaderEmail = reg.user?.email || '';

            return (
              <div
                key={reg._id}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
                        {reg.event?.category}
                      </span>
                      {reg.registrationType === 'team' && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                            isLeader
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-indigo-100 text-indigo-700'
                          }`}
                        >
                          {isLeader ? 'Team Leader' : 'Team Member'}
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900">{reg.event?.title}</h3>
                    <p className="text-xs text-slate-500">
                      {reg.event?.venue} ·{' '}
                      {reg.event?.date && new Date(reg.event.date).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusBadge status={reg.status} />
                </div>

                <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl text-xs">
                  <div>
                    <span className="text-slate-400 block">Mode</span>
                    <span className="font-semibold capitalize">{reg.registrationType}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Current Round</span>
                    <span className="font-semibold">{reg.currentRound || 'Registered'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Attendance</span>
                    <span className="font-semibold">
                      {reg.checkedIn ? (
                        <span className="text-emerald-600 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Checked In
                        </span>
                      ) : (
                        'Pending'
                      )}
                    </span>
                  </div>
                </div>

                {reg.registrationType === 'team' && (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        Team: {reg.teamName || 'Unnamed Team'} ({1 + (reg.teamMembers?.length || 0)}{' '}
                        members)
                      </span>
                      {reg.status !== 'cancelled' && canManageTeam && (
                        <button
                          onClick={() => openTeamEditor(reg)}
                          className="text-amber-600 font-semibold hover:underline inline-flex items-center gap-1"
                        >
                          <Users className="w-3.5 h-3.5" /> Manage Team
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/60">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900">{leaderName}</span>
                          {isLeader && (
                            <span className="ml-1.5 text-[10px] font-bold text-amber-700">
                              (You)
                            </span>
                          )}
                          {leaderEmail && (
                            <span className="block text-[11px] text-slate-500 truncate">
                              {leaderEmail}
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[10px] font-bold shrink-0">
                          <Crown className="w-3 h-3" /> Leader
                        </span>
                      </div>

                      {(reg.teamMembers || []).map((m, idx) => {
                        const memberUserId = String(m.user?._id || m.user || '');
                        const isSelf = user?.id && memberUserId === String(user.id);
                        const memberName = m.user?.name || m.name;
                        const memberEmail = m.user?.email || m.email;
                        return (
                          <div
                            key={m._id || idx}
                            className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/60"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-800">{memberName}</span>
                              {isSelf && (
                                <span className="ml-1.5 text-[10px] font-bold text-indigo-700">
                                  (You)
                                </span>
                              )}
                              <span className="block text-[11px] text-slate-500 truncate">
                                {memberEmail}
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold shrink-0">
                              {m.role || 'Member'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {reg.status !== 'cancelled' && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => setQrReg(reg)}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5" /> View QR Pass
                    </button>

                    {canManageTeam && (
                      <button
                        onClick={() => handleCancel(reg._id)}
                        className="ml-auto text-xs font-semibold text-rose-600 hover:underline"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <QrPassModal registration={qrReg} onClose={() => setQrReg(null)} />

      {/* Team Edit Modal */}
      {teamEditReg && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Manage Team</h3>
              <button
                onClick={() => setTeamEditReg(null)}
                className="p-1 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {teamError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {teamError}
              </div>
            )}
            <form onSubmit={saveTeam} className="space-y-3">
              <input
                required
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Team Name"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {teamMembers.map((m, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      placeholder="Name (optional)"
                      value={m.name}
                      onChange={(e) => {
                        const next = [...teamMembers];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setTeamMembers(next);
                      }}
                      className="col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      required
                      type="email"
                      placeholder="Registered UDAAN Email"
                      value={m.email}
                      onChange={(e) => {
                        const next = [...teamMembers];
                        next[idx] = { ...next[idx], email: e.target.value };
                        setTeamMembers(next);
                      }}
                      className="col-span-6 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setTeamMembers(teamMembers.filter((_, i) => i !== idx))}
                      className="col-span-1 text-rose-500 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              {1 + teamMembers.length < (teamEditReg.event?.maxTeamSize || 4) && (
                <button
                  type="button"
                  onClick={() =>
                    setTeamMembers([
                      ...teamMembers,
                      { name: '', email: '', phone: '', role: 'Member' },
                    ])
                  }
                  className="text-xs font-semibold text-amber-600 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Team Member
                </button>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTeamEditReg(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-semibold"
                >
                  Save Team
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
