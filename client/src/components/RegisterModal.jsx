import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, Users, User } from 'lucide-react';
import api from '../api/client';

export default function RegisterModal({ isOpen, onClose, event, onRegistered }) {
  const [registrationType, setRegistrationType] = useState('individual');
  const [teamName, setTeamName] = useState('');
  const [teamMembers, setTeamMembers] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!event) return;
    if (event.registrationType === 'team') {
      setRegistrationType('team');
      const needed = Math.max(0, (event.minTeamSize || 2) - 1);
      setTeamMembers(
        Array.from({ length: needed }, () => ({ name: '', email: '', phone: '', role: 'Member' }))
      );
    } else {
      setRegistrationType('individual');
      setTeamMembers([]);
    }
    setTeamName('');
    setError('');
  }, [event, isOpen]);

  if (!isOpen || !event) return null;

  const addMember = () => {
    if (1 + teamMembers.length >= event.maxTeamSize) return;
    setTeamMembers([...teamMembers, { name: '', email: '', phone: '', role: 'Member' }]);
  };

  const updateMember = (idx, field, val) => {
    const next = [...teamMembers];
    next[idx] = { ...next[idx], [field]: val };
    setTeamMembers(next);
  };

  const removeMember = (idx) => {
    setTeamMembers(teamMembers.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post('/registrations', {
        eventId: event._id,
        registrationType,
        teamName: registrationType === 'team' ? teamName : '',
        teamMembers: registrationType === 'team' ? teamMembers : [],
      });
      onRegistered(res.data.registration);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col shadow-xl">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Register for {event.title}</h3>
            <p className="text-xs text-slate-500">
              {event.venue} · {new Date(event.date).toLocaleDateString()}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          {event.registrationType === 'both' && (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRegistrationType('individual')}
                className={`p-3 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition ${
                  registrationType === 'individual'
                    ? 'border-amber-500 bg-amber-50 text-amber-900'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <User className="w-4 h-4" /> Individual
              </button>
              <button
                type="button"
                onClick={() => setRegistrationType('team')}
                className={`p-3 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition ${
                  registrationType === 'team'
                    ? 'border-amber-500 bg-amber-50 text-amber-900'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Users className="w-4 h-4" /> Team ({event.minTeamSize}-{event.maxTeamSize})
              </button>
            </div>
          )}

          {registrationType === 'team' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Team Name</label>
                <input
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g., Quantum Builders"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-semibold text-slate-600 block">
                      Team Members (You are Team Leader · {1 + teamMembers.length}/{event.maxTeamSize})
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Enter the registered UDAAN email of each team member.
                    </span>
                  </div>
                  {1 + teamMembers.length < event.maxTeamSize && (
                    <button
                      type="button"
                      onClick={addMember}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Member
                    </button>
                  )}
                </div>

                {teamMembers.map((m, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Member #{idx + 2}</span>
                      {1 + teamMembers.length > event.minTeamSize && (
                        <button
                          type="button"
                          onClick={() => removeMember(idx)}
                          className="text-rose-500 hover:text-rose-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        placeholder="Full Name (optional)"
                        value={m.name}
                        onChange={(e) => updateMember(idx, 'name', e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <input
                        required
                        type="email"
                        placeholder="Registered UDAAN Email"
                        value={m.email}
                        onChange={(e) => updateMember(idx, 'email', e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <input
                        placeholder="Phone / Role"
                        value={m.phone}
                        onChange={(e) => updateMember(idx, 'phone', e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {registrationType === 'individual' && (
            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/70 text-sm text-amber-900">
              You are registering as an individual participant. A unique QR entry pass will be
              generated immediately upon confirmation.
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? 'Registering...' : 'Confirm Registration'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
