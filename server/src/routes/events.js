import express from 'express';
import Event from '../models/Event.js';
import Registration from '../models/Registration.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { protect, authorize, optionalAuth } from '../middleware/auth.js';

const router = express.Router();

// GET /api/events/staff/users - list event managers & volunteers for assignment
router.get('/staff/users', protect, authorize('admin', 'event_manager'), async (_req, res) => {
  try {
    const managers = await User.find({ role: { $in: ['admin', 'event_manager'] } })
      .select('name email role organization')
      .sort('name');
    const volunteers = await User.find({ role: 'volunteer' })
      .select('name email role organization phone')
      .sort('name');
    res.json({ managers, volunteers });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/events
router.get('/', optionalAuth, async (req, res) => {
  try {
    const { category, search, status, scope } = req.query;
    const filter = {};

    if (category && category !== 'All') filter.category = category;
    if (status && status !== 'All') filter.status = status;
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { venue: { $regex: search, $options: 'i' } },
      ];
    }

    if (scope === 'managed' && req.user) {
      if (req.user.role !== 'admin') {
        filter.manager = req.user._id;
      }
    } else if (scope === 'volunteered' && req.user) {
      if (req.user.role === 'admin') {
        filter['volunteers.0'] = { $exists: true };
      } else {
        filter['volunteers.user'] = req.user._id;
      }
    }

    const events = await Event.find(filter)
      .populate('manager', 'name email')
      .populate('volunteers.user', 'name email phone')
      .sort({ date: 1 });

    // Attach registration counts
    const counts = await Registration.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      { $group: { _id: '$event', count: { $sum: 1 }, checkedIn: { $sum: { $cond: ['$checkedIn', 1, 0] } } } },
    ]);

    const countMap = new Map(counts.map((c) => [String(c._id), c]));

    const enriched = events.map((ev) => {
      const stats = countMap.get(String(ev._id)) || { count: 0, checkedIn: 0 };
      return {
        ...ev.toObject(),
        registeredCount: stats.count,
        checkedInCount: stats.checkedIn,
      };
    });

    res.json({ events: enriched });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/events/:id
router.get('/:id', async (req, res) => {
  try {
    const event = await Event.findById(req.params.id)
      .populate('manager', 'name email phone')
      .populate('volunteers.user', 'name email phone');

    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }

    const registeredCount = await Registration.countDocuments({
      event: event._id,
      status: { $ne: 'cancelled' },
    });

    const checkedInCount = await Registration.countDocuments({
      event: event._id,
      checkedIn: true,
    });

    res.json({
      event: {
        ...event.toObject(),
        registeredCount,
        checkedInCount,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/events
router.post('/', protect, authorize('admin', 'event_manager'), async (req, res) => {
  try {
    const data = { ...req.body, createdBy: req.user._id };
    if (!data.manager) {
      data.manager = req.user._id;
    }
    const event = await Event.create(data);

    await Notification.create({
      title: `New Event: ${event.title}`,
      message: `${event.title} (${event.category}) is now open for registration at ${event.venue}.`,
      type: 'event',
      targetRole: 'all',
      event: event._id,
      createdBy: req.user._id,
    });

    const populated = await Event.findById(event._id)
      .populate('manager', 'name email')
      .populate('volunteers.user', 'name email');

    res.status(201).json({ event: populated });
  } catch (err) {
    res.status(400).json({ message: err.message || 'Failed to create event' });
  }
});

// PUT /api/events/:id
router.put('/:id', protect, authorize('admin', 'event_manager'), async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });

    if (
      req.user.role === 'event_manager' &&
      event.manager &&
      String(event.manager) !== String(req.user._id)
    ) {
      return res.status(403).json({ message: 'You can only edit events assigned to you' });
    }

    const allowedFields = [
      'title',
      'description',
      'category',
      'venue',
      'date',
      'endDate',
      'registrationDeadline',
      'registrationType',
      'minTeamSize',
      'maxTeamSize',
      'maxParticipants',
      'rules',
      'schedule',
      'rounds',
      'manager',
      'volunteers',
      'accentColor',
      'status',
    ];

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        event[field] = req.body[field];
      }
    });

    await event.save();

    const populated = await Event.findById(event._id)
      .populate('manager', 'name email')
      .populate('volunteers.user', 'name email phone');

    res.json({ event: populated });
  } catch (err) {
    res.status(400).json({ message: err.message || 'Failed to update event' });
  }
});

// PUT /api/events/:id/rounds
router.put('/:id/rounds', protect, authorize('admin', 'event_manager'), async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });

    if (
      req.user.role === 'event_manager' &&
      event.manager &&
      String(event.manager) !== String(req.user._id)
    ) {
      return res.status(403).json({ message: 'Not authorized for this event' });
    }

    event.rounds = req.body.rounds || [];
    await event.save();

    await Notification.create({
      title: `Rounds Updated: ${event.title}`,
      message: `Event rounds for ${event.title} have been updated by the organizer.`,
      type: 'event',
      targetRole: 'all',
      event: event._id,
      createdBy: req.user._id,
    });

    res.json({ event });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// PUT /api/events/:id/volunteers
router.put('/:id/volunteers', protect, authorize('admin', 'event_manager'), async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });

    if (
      req.user.role === 'event_manager' &&
      event.manager &&
      String(event.manager) !== String(req.user._id)
    ) {
      return res.status(403).json({ message: 'Not authorized for this event' });
    }

    event.volunteers = req.body.volunteers || [];
    await event.save();

    // Notify newly assigned volunteers
    for (const v of event.volunteers) {
      await Notification.create({
        title: `Volunteer Assignment: ${event.title}`,
        message: `You have been assigned to ${event.title} — Responsibility: ${v.responsibility}.`,
        type: 'event',
        targetRole: 'volunteer',
        event: event._id,
        recipient: v.user,
        createdBy: req.user._id,
      });
    }

    const populated = await Event.findById(event._id)
      .populate('manager', 'name email')
      .populate('volunteers.user', 'name email phone');

    res.json({ event: populated });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /api/events/:id
router.delete('/:id', protect, authorize('admin', 'event_manager'), async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });

    if (
      req.user.role === 'event_manager' &&
      event.manager &&
      String(event.manager) !== String(req.user._id)
    ) {
      return res.status(403).json({ message: 'Not authorized to delete this event' });
    }

    await Registration.deleteMany({ event: event._id });
    await event.deleteOne();

    res.json({ message: 'Event deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
