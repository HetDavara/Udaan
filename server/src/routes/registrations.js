import express from 'express';
import Event from '../models/Event.js';
import Registration from '../models/Registration.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { protect, authorize } from '../middleware/auth.js';
import { generateQrToken, generateQrDataUrl } from '../utils/qr.js';

const router = express.Router();

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function resolveAndValidateTeamMembers({
  event,
  leaderUser,
  rawMembers,
  excludeRegistrationId = null,
}) {
  if (!Array.isArray(rawMembers)) {
    throw createHttpError(400, 'Team members must be an array.');
  }

  const totalMembers = 1 + rawMembers.length;
  if (totalMembers < event.minTeamSize || totalMembers > event.maxTeamSize) {
    throw createHttpError(
      400,
      `Team size (including leader) must be between ${event.minTeamSize} and ${event.maxTeamSize}`
    );
  }

  const leaderEmail = leaderUser.email.trim().toLowerCase();
  const seenEmails = new Set();
  const normalizedInputs = [];

  for (const raw of rawMembers) {
    const email = typeof raw?.email === 'string' ? raw.email.trim().toLowerCase() : '';
    if (!email) {
      throw createHttpError(400, 'Each team member must have a valid email address.');
    }
    if (email === leaderEmail) {
      throw createHttpError(
        400,
        'You cannot add yourself as a team member. You are already the team leader.'
      );
    }
    if (seenEmails.has(email)) {
      throw createHttpError(
        400,
        `Duplicate team member email (${email}). Each team member can only be added once.`
      );
    }
    seenEmails.add(email);
    normalizedInputs.push({
      email,
      name: typeof raw?.name === 'string' ? raw.name.trim() : '',
      phone: typeof raw?.phone === 'string' ? raw.phone.trim() : '',
      role: typeof raw?.role === 'string' ? raw.role.trim() : 'Member',
    });
  }

  const memberEmails = normalizedInputs.map((m) => m.email);
  const foundUsers = memberEmails.length
    ? await User.find({ email: { $in: memberEmails } }).select(
        '_id name email phone organization'
      )
    : [];
  const userByEmail = new Map(foundUsers.map((u) => [u.email.toLowerCase(), u]));

  const missingEmails = memberEmails.filter((em) => !userByEmail.has(em));
  if (missingEmails.length > 0) {
    throw createHttpError(
      400,
      `The following email(s) are not registered in UDAAN: ${missingEmails.join(', ')}. Every team member must have an UDAAN account.`
    );
  }

  const memberUserIds = foundUsers.map((u) => u._id);
  const allParticipantIds = [leaderUser._id, ...memberUserIds];

  const conflictFilter = {
    event: event._id,
    status: { $ne: 'cancelled' },
    $or: [
      { user: { $in: allParticipantIds } },
      { 'teamMembers.user': { $in: allParticipantIds } },
    ],
  };
  if (excludeRegistrationId) {
    conflictFilter._id = { $ne: excludeRegistrationId };
  }

  const conflictingReg = await Registration.findOne(conflictFilter)
    .populate('user', 'email')
    .populate('teamMembers.user', 'email');

  if (conflictingReg) {
    const idSet = new Set(allParticipantIds.map((id) => String(id)));
    let conflictEmail = null;
    if (conflictingReg.user && idSet.has(String(conflictingReg.user._id))) {
      conflictEmail = conflictingReg.user.email;
    } else {
      const matchedMember = (conflictingReg.teamMembers || []).find(
        (tm) => tm.user && idSet.has(String(tm.user._id || tm.user))
      );
      conflictEmail = matchedMember?.user?.email || matchedMember?.email;
    }
    throw createHttpError(
      400,
      conflictEmail
        ? `${conflictEmail} is already registered for this event.`
        : 'One or more team members are already registered for this event.'
    );
  }

  return normalizedInputs.map((item) => {
    const memberUser = userByEmail.get(item.email);
    return {
      user: memberUser._id,
      name: item.name || memberUser.name,
      email: memberUser.email,
      phone: item.phone || memberUser.phone || '',
      role: item.role || 'Member',
    };
  });
}

function formatRegistrationForUser(regDoc, currentUserId) {
  const reg = regDoc.toObject ? regDoc.toObject() : { ...regDoc };
  const leaderId = String(reg.user?._id || reg.user);
  const isLeader = leaderId === String(currentUserId);
  reg.myTeamRole =
    reg.registrationType === 'team' ? (isLeader ? 'leader' : 'member') : 'individual';
  return reg;
}

// POST /api/registrations - register for an event (individual or team)
router.post('/', protect, async (req, res) => {
  try {
    const { eventId, registrationType = 'individual', teamName = '', teamMembers = [] } = req.body;
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }

    if (event.status === 'cancelled' || event.status === 'completed') {
      return res.status(400).json({ message: `Registration is closed (${event.status})` });
    }

    if (event.registrationDeadline && new Date(event.registrationDeadline) < new Date()) {
      return res.status(400).json({ message: 'Registration deadline has passed' });
    }

    if (event.registrationType !== 'both' && event.registrationType !== registrationType) {
      return res.status(400).json({
        message: `This event only accepts ${event.registrationType} registrations`,
      });
    }

    const existingAsLeader = await Registration.findOne({ event: event._id, user: req.user._id });
    if (existingAsLeader && existingAsLeader.status !== 'cancelled') {
      return res.status(400).json({ message: 'You are already registered for this event' });
    }

    const existingAsMember = await Registration.findOne({
      event: event._id,
      status: { $ne: 'cancelled' },
      'teamMembers.user': req.user._id,
    });
    if (existingAsMember) {
      return res.status(400).json({
        message: 'You are already registered for this event as part of a team',
      });
    }

    const activeCount = await Registration.countDocuments({
      event: event._id,
      status: { $ne: 'cancelled' },
    });

    if (activeCount >= event.maxParticipants) {
      return res.status(400).json({ message: 'Event registration limit reached' });
    }

    let resolvedMembers = [];
    if (registrationType === 'team') {
      if (!teamName.trim()) {
        return res.status(400).json({ message: 'Team name is required for team registration' });
      }
      resolvedMembers = await resolveAndValidateTeamMembers({
        event,
        leaderUser: req.user,
        rawMembers: teamMembers,
      });
    }

    if (existingAsLeader && existingAsLeader.status === 'cancelled') {
      await existingAsLeader.deleteOne();
    }

    const registration = new Registration({
      event: event._id,
      user: req.user._id,
      registrationType,
      teamName: registrationType === 'team' ? teamName.trim() : '',
      teamMembers: registrationType === 'team' ? resolvedMembers : [],
      status: 'confirmed',
    });

    const qrToken = generateQrToken(registration._id, event._id, req.user._id);
    const qrCodeDataUrl = await generateQrDataUrl(qrToken);
    registration.qrToken = qrToken;
    registration.qrCodeDataUrl = qrCodeDataUrl;

    await registration.save();

    const notifications = [
      {
        title: `Registered: ${event.title}`,
        message: `Your registration for ${event.title} is confirmed! Your QR pass is ready.`,
        type: 'registration',
        recipient: req.user._id,
        event: event._id,
        createdBy: req.user._id,
      },
      ...resolvedMembers.map((member) => ({
        title: `Added to Team: ${registration.teamName}`,
        message: `${req.user.name} added you to team "${registration.teamName}" for ${event.title}.`,
        type: 'registration',
        recipient: member.user,
        event: event._id,
        createdBy: req.user._id,
      })),
    ];
    await Notification.insertMany(notifications);

    const populated = await Registration.findById(registration._id)
      .populate('event', 'title category date venue status rounds')
      .populate('user', 'name email phone organization')
      .populate('teamMembers.user', 'name email phone organization');

    return res.status(201).json({
      registration: formatRegistrationForUser(populated, req.user._id),
    });
  } catch (err) {
    return res.status(err.status || 400).json({ message: err.message || 'Registration failed' });
  }
});

// GET /api/registrations/my
router.get('/my', protect, async (req, res) => {
  try {
    const registrations = await Registration.find({
      $or: [{ user: req.user._id }, { 'teamMembers.user': req.user._id }],
    })
      .populate(
        'event',
        'title description category date venue status registrationType minTeamSize maxTeamSize rounds'
      )
      .populate('user', 'name email phone organization')
      .populate('teamMembers.user', 'name email phone organization')
      .sort({ createdAt: -1 });

    res.json({
      registrations: registrations.map((r) => formatRegistrationForUser(r, req.user._id)),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/registrations/event/:eventId
router.get(
  '/event/:eventId',
  protect,
  authorize('admin', 'event_manager', 'volunteer'),
  async (req, res) => {
    try {
      const registrations = await Registration.find({ event: req.params.eventId })
        .populate('user', 'name email phone organization')
        .populate('teamMembers.user', 'name email phone organization')
        .populate('checkedInBy', 'name email')
        .sort({ createdAt: -1 });

      res.json({ registrations });
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  }
);

// PUT /api/registrations/:id/team
router.put('/:id/team', protect, async (req, res) => {
  try {
    const registration = await Registration.findById(req.params.id)
      .populate('event')
      .populate('user', 'name email phone organization');
    if (!registration) {
      return res.status(404).json({ message: 'Registration not found' });
    }

    if (
      String(registration.user._id || registration.user) !== String(req.user._id) &&
      req.user.role !== 'admin'
    ) {
      return res.status(403).json({ message: 'Only the team leader can edit this team' });
    }

    const { teamName, teamMembers } = req.body;
    if (registration.registrationType !== 'team') {
      return res.status(400).json({ message: 'Only team registrations can manage team members' });
    }

    if (teamName !== undefined) {
      if (!String(teamName).trim()) {
        return res.status(400).json({ message: 'Team name cannot be empty' });
      }
      registration.teamName = String(teamName).trim();
    }

    if (Array.isArray(teamMembers)) {
      registration.teamMembers = await resolveAndValidateTeamMembers({
        event: registration.event,
        leaderUser: registration.user,
        rawMembers: teamMembers,
        excludeRegistrationId: registration._id,
      });
    }

    await registration.save();

    const populated = await Registration.findById(registration._id)
      .populate(
        'event',
        'title description category date venue status registrationType minTeamSize maxTeamSize rounds'
      )
      .populate('user', 'name email phone organization')
      .populate('teamMembers.user', 'name email phone organization');

    return res.json({
      registration: formatRegistrationForUser(populated, req.user._id),
    });
  } catch (err) {
    return res.status(err.status || 400).json({ message: err.message });
  }
});

// PUT /api/registrations/:id/round
router.put('/:id/round', protect, authorize('admin', 'event_manager'), async (req, res) => {
  try {
    const registration = await Registration.findById(req.params.id);
    if (!registration) return res.status(404).json({ message: 'Registration not found' });

    if (req.body.currentRound !== undefined) registration.currentRound = req.body.currentRound;
    if (req.body.status !== undefined) registration.status = req.body.status;
    await registration.save();

    res.json({ registration });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /api/registrations/:id - cancel registration
router.delete('/:id', protect, async (req, res) => {
  try {
    const registration = await Registration.findById(req.params.id);
    if (!registration) return res.status(404).json({ message: 'Registration not found' });

    if (
      String(registration.user) !== String(req.user._id) &&
      !['admin', 'event_manager'].includes(req.user.role)
    ) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    registration.status = 'cancelled';
    await registration.save();

    res.json({ message: 'Registration cancelled' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
