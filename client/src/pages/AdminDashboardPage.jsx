import React, { useState, useEffect } from 'react';
import {
  Users,
  CalendarDays,
  Ticket,
  CheckCircle2,
  Plus,
  Trash2,
  Search,
} from 'lucide-react';
import api from '../api/client';
import EventFormModal from '../components/EventFormModal';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import Toast from '../components/Toast';

export default function AdminDashboardPage() {
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadAll = async () => {
    try {
      const [ov, us, ev, pt] = await Promise.all([
        api.get('/admin/overview'),
        api.get('/admin/users', { params: { search: userSearch } }),
        api.get('/events'),
        api.get('/admin/participants'),
      ]);
      setOverview(ov.data);
      setUsers(us.data.users || []);
      setEvents(ev.data.events || []);
      setParticipants(pt.data.registrations || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, [userSearch]);

  const handleRoleChange = async (userId, role) => {
    try {
      await api.put(`/admin/users/${userId}/role`, { role });
      showToast('User role updated');
      loadAll();
    } catch (err) {
      showToast(err.response?.data?.message || 'Role update failed');
    }
  };

  const handleDeleteUser = async (userId) => {
    if (!window.confirm('Delete this user?')) return;
    try {
      await api.delete(`/admin/users/${userId}`);
      showToast('User deleted');
      loadAll();
    } catch (err) {
      showToast(err.response?.data?.message || 'Could not delete user');
    }
  };

  const handleDeleteEvent = async (id) => {
    if (!window.confirm('Delete this event?')) return;
    try {
      await api.delete(`/events/${id}`);
      showToast('Event deleted');
      loadAll();
    } catch (err) {
      showToast(err.response?.data?.message || 'Could not delete event');
    }
  };

  const stats = overview?.stats || {};

  const volunteerAssignments = events.flatMap((ev) =>
    (ev.volunteers || []).map((v, idx) => ({
      id: `${ev._id}-${v.user?._id || idx}`,
      volunteerName: v.user?.name || 'Unknown Volunteer',
      volunteerEmail: v.user?.email || '',
      volunteerPhone: v.user?.phone || '—',
      responsibility: v.responsibility || 'General Event Support',
      eventTitle: ev.title,
      eventCategory: ev.category,
      eventVenue: ev.venue,
      eventStatus: ev.status,
      managerName: ev.manager?.name || '—',
    }))
  );

  return (
    <div className="space-y-6">
      <Toast message={toast} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Admin Command Center</h1>
          <p className="text-sm text-slate-500">
            Manage UDAAN users, roles, events, and participant registrations.
          </p>
        </div>
        <button
          onClick={() => {
            setEditingEvent(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold shadow-xs"
        >
          <Plus className="w-4 h-4" /> Create Event
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Users"
          value={stats.totalUsers ?? '—'}
          icon={Users}
          colorClass="text-indigo-600 bg-indigo-50"
        />
        <StatCard
          label="Total Events"
          value={stats.totalEvents ?? '—'}
          icon={CalendarDays}
          colorClass="text-amber-600 bg-amber-50"
        />
        <StatCard
          label="Registrations"
          value={stats.totalRegistrations ?? '—'}
          icon={Ticket}
          colorClass="text-blue-600 bg-blue-50"
        />
        <StatCard
          label="Checked In"
          value={stats.checkedInCount ?? '—'}
          icon={CheckCircle2}
          colorClass="text-emerald-600 bg-emerald-50"
        />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'users', label: `Users & Roles (${users.length})` },
          { id: 'events', label: `All Events (${events.length})` },
          { id: 'participants', label: `Participants (${participants.length})` },
          { id: 'volunteers', label: `Volunteer Desk (${volunteerAssignments.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
              tab === t.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="font-bold text-slate-900">Recent Registrations</h3>
            <div className="divide-y divide-slate-100">
              {(overview?.recentRegistrations || []).map((r) => (
                <div key={r._id} className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{r.user?.name}</p>
                    <p className="text-xs text-slate-500">
                      {r.event?.title} · {r.registrationType}
                    </p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="font-bold text-slate-900">Role Distribution</h3>
            <div className="space-y-3">
              {['admin', 'event_manager', 'volunteer', 'participant'].map((role) => (
                <div key={role} className="flex items-center justify-between text-sm">
                  <span className="capitalize text-slate-600">{role.replace('_', ' ')}</span>
                  <span className="font-bold text-slate-900">
                    {overview?.roleCounts?.[role] || 0}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Verified</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u._id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{u.name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{u.organization || '—'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                          u.isVerified
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {u.isVerified ? 'Verified' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u._id, e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
                      >
                        <option value="participant">Participant</option>
                        <option value="volunteer">Volunteer</option>
                        <option value="event_manager">Event Manager</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleDeleteUser(u._id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                        title="Delete User"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'events' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Manager</th>
                <th className="px-4 py-3">Volunteers</th>
                <th className="px-4 py-3">Registrations</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((ev) => (
                <tr key={ev._id}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{ev.title}</td>
                  <td className="px-4 py-3 text-xs">{ev.category}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{ev.manager?.name || '—'}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {(ev.volunteers || []).length} assigned
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {ev.registeredCount || 0} / {ev.maxParticipants}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={ev.status} />
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      onClick={() => {
                        setEditingEvent(ev);
                        setFormOpen(true);
                      }}
                      className="text-xs font-semibold text-amber-600 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDeleteEvent(ev._id)}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'participants' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Participant</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Type / Team</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Check-In</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {participants.map((p) => (
                <tr key={p._id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{p.user?.name}</p>
                    <p className="text-xs text-slate-500">{p.user?.email}</p>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium">{p.event?.title}</td>
                  <td className="px-4 py-3 text-xs capitalize">
                    {p.registrationType}
                    {p.teamName ? ` (${p.teamName})` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={p.status} />
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {p.checkedIn ? (
                      <span className="text-emerald-600 font-semibold">Checked In</span>
                    ) : (
                      <span className="text-slate-400">Pending</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'volunteers' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          {volunteerAssignments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No volunteers have been assigned to any events yet.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Volunteer</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Assigned Event</th>
                  <th className="px-4 py-3">Responsibility</th>
                  <th className="px-4 py-3">Manager</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {volunteerAssignments.map((va) => (
                  <tr key={va.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{va.volunteerName}</p>
                      <p className="text-xs text-slate-500">{va.volunteerEmail}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{va.volunteerPhone}</td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-semibold text-slate-900">{va.eventTitle}</p>
                      <p className="text-[11px] text-slate-500">
                        {va.eventCategory} · {va.eventVenue}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-emerald-700">
                      {va.responsibility}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{va.managerName}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={va.eventStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <EventFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        initialEvent={editingEvent}
        onSaved={() => {
          loadAll();
          showToast(editingEvent ? 'Event updated' : 'Event created');
        }}
      />
    </div>
  );
}
