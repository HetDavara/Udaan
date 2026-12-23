import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { QrCode, CheckCircle2, MapPin, Calendar, ClipboardCheck } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function VolunteerDashboardPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  useEffect(() => {
    api.get('/events', { params: { scope: 'volunteered' } }).then((res) => {
      const list = res.data.events || [];
      setEvents(list);
      if (list.length > 0) loadEventParticipants(list[0]);
    });
  }, []);

  const loadEventParticipants = async (ev) => {
    setSelectedEvent(ev);
    try {
      const res = await api.get(`/attendance/event/${ev._id}`);
      setParticipants(res.data.registrations || []);
    } catch {
      setParticipants([]);
    }
  };

  const handleManualCheckIn = async (regId) => {
    try {
      const res = await api.post(`/attendance/manual/${regId}`);
      showToast(res.data.message);
      loadEventParticipants(selectedEvent);
    } catch (err) {
      showToast(err.response?.data?.message || 'Check-in failed');
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-slate-900 text-white text-sm font-medium shadow-lg">
          {toast}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Volunteer Desk</h1>
          <p className="text-sm text-slate-500">
            View your assigned UDAAN events, responsibilities, and assist with attendance.
          </p>
        </div>
        <Link
          to="/qr-scanner"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold shadow-xs"
        >
          <QrCode className="w-4 h-4" /> Open QR Scanner
        </Link>
      </div>

      {events.length === 0 ? (
        <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-slate-500">
          You have no assigned volunteer events yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-3">
            {events.map((ev) => {
              const myAssignment = (ev.volunteers || []).find(
                (v) => String(v.user?._id || v.user) === String(user?.id)
              );
              return (
                <button
                  key={ev._id}
                  onClick={() => loadEventParticipants(ev)}
                  className={`w-full text-left p-4 rounded-2xl border transition cursor-pointer ${
                    selectedEvent?._id === ev._id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white border-slate-200 hover:border-amber-300'
                  }`}
                >
                  <h3 className="font-bold text-base">{ev.title}</h3>
                  <div
                    className={`text-xs mt-1 space-y-1 ${
                      selectedEvent?._id === ev._id ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    <p className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" /> {ev.venue}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" /> {new Date(ev.date).toLocaleDateString()}
                    </p>
                    {myAssignment ? (
                      <p className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 font-semibold">
                        <ClipboardCheck className="w-3.5 h-3.5" /> {myAssignment.responsibility}
                      </p>
                    ) : (
                      <p className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 font-semibold">
                        <ClipboardCheck className="w-3.5 h-3.5" /> {(ev.volunteers || []).length} Volunteers Assigned
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {selectedEvent && (
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">
                    Participants — {selectedEvent.title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {participants.filter((p) => p.checkedIn).length} of {participants.length} checked in
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3">Participant</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3">Team</th>
                      <th className="px-4 py-3 text-right">Attendance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {participants.map((p) => (
                      <tr key={p._id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{p.user?.name}</p>
                          <p className="text-slate-500">{p.user?.email}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{p.user?.phone || '—'}</td>
                        <td className="px-4 py-3">{p.teamName || 'Individual'}</td>
                        <td className="px-4 py-3 text-right">
                          {p.checkedIn ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Checked In
                            </span>
                          ) : (
                            <button
                              onClick={() => handleManualCheckIn(p._id)}
                              className="px-3 py-1 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                            >
                              Mark Present
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
