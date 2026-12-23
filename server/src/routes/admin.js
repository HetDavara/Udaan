import express from 'express';
import User from '../models/User.js';
import Event from '../models/Event.js';
import Registration from '../models/Registration.js';
import { protect, authorize } from '../middleware/auth.js';

const router = express.Router();

// GET /api/admin/overview
router.get('/overview', protect, authorize('admin'), async (_req, res) => {
  try {
    const [
      totalUsers,
      totalEvents,
      totalRegistrations,
      checkedInCount,
      roleCounts,
      recentRegistrations,
    ] = await Promise.all([
      User.countDocuments(),
      Event.countDocuments(),
      Registration.countDocuments({ status: { $ne: 'cancelled' } }),
      Registration.countDocuments({ checkedIn: true }),
      User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
      Registration.find({ status: { $ne: 'cancelled' } })
        .populate('user', 'name email organization')
        .populate('event', 'title category')
        .sort({ createdAt: -1 })
        .limit(8),
    ]);

    res.json({
      stats: {
        totalUsers,
        totalEvents,
        totalRegistrations,
        checkedInCount,
      },
      roleCounts: roleCounts.reduce((acc, r) => ({ ...acc, [r._id]: r.count }), {}),
      recentRegistrations,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/admin/users
router.get('/users', protect, authorize('admin'), async (req, res) => {
  try {
    const { search, role } = req.query;
    const filter = {};
    if (role && role !== 'all') filter.role = role;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { organization: { $regex: search, $options: 'i' } },
      ];
    }

    const users = await User.find(filter).select('-password').sort({ createdAt: -1 });
    res.json({ users });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/admin/users/:id/role
router.put('/users/:id/role', protect, authorize('admin'), async (req, res) => {
  try {
    const { role, isVerified, emailVerified } = req.body;
    const user = await User.findById(req.params.id).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (role) {
      if (!['admin', 'event_manager', 'volunteer', 'participant'].includes(role)) {
        return res.status(400).json({ message: 'Invalid role' });
      }
      user.role = role;
    }
    const nextVerified =
      typeof emailVerified === 'boolean'
        ? emailVerified
        : typeof isVerified === 'boolean'
          ? isVerified
          : undefined;
    if (typeof nextVerified === 'boolean') {
      user.emailVerified = nextVerified;
      user.isVerified = nextVerified;
    }
    await user.save();

    res.json({ user });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /api/admin/users/:id
router.delete('/users/:id', protect, authorize('admin'), async (req, res) => {
  try {
    if (String(req.params.id) === String(req.user._id)) {
      return res.status(400).json({ message: 'You cannot delete your own admin account' });
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ message: 'User deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/admin/participants - all registrations across events
router.get('/participants', protect, authorize('admin'), async (_req, res) => {
  try {
    const registrations = await Registration.find()
      .populate('user', 'name email phone organization')
      .populate('event', 'title category date venue')
      .sort({ createdAt: -1 });
    res.json({ registrations });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
