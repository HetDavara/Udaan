import dotenv from 'dotenv';
import connectDB from './config/db.js';
import User from './models/User.js';
import Event from './models/Event.js';
import Registration from './models/Registration.js';
import Notification from './models/Notification.js';
import { generateQrToken, generateQrDataUrl } from './utils/qr.js';

dotenv.config();

export async function seedDatabaseIfEmpty() {
  const existingUsers = await User.countDocuments();
  if (existingUsers > 0) return;

  console.log('Seeding initial UDAAN data...');

  const admin = await User.create({
    name: 'Aarav Sharma',
    email: 'admin@udaan.org',
    password: 'Password123!',
    role: 'admin',
    phone: '+91 98765 43210',
    organization: 'UDAAN Core Committee',
    emailVerified: true,
    isVerified: true,
  });

  const manager1 = await User.create({
    name: 'Priya Nair',
    email: 'manager@udaan.org',
    password: 'Password123!',
    role: 'event_manager',
    phone: '+91 98765 43211',
    organization: 'Tech & Innovation Wing',
    emailVerified: true,
    isVerified: true,
  });

  const manager2 = await User.create({
    name: 'Rohan Verma',
    email: 'rohan.manager@udaan.org',
    password: 'Password123!',
    role: 'event_manager',
    phone: '+91 98765 43212',
    organization: 'Cultural & Arts Council',
    emailVerified: true,
    isVerified: true,
  });

  const volunteer1 = await User.create({
    name: 'Sneha Patel',
    email: 'volunteer@udaan.org',
    password: 'Password123!',
    role: 'volunteer',
    phone: '+91 98765 43213',
    organization: 'UDAAN Hospitality',
    emailVerified: true,
    isVerified: true,
  });

  const volunteer2 = await User.create({
    name: 'Kabir Mehta',
    email: 'kabir.vol@udaan.org',
    password: 'Password123!',
    role: 'volunteer',
    phone: '+91 98765 43214',
    organization: 'UDAAN Logistics',
    emailVerified: true,
    isVerified: true,
  });

  const participant1 = await User.create({
    name: 'Ananya Gupta',
    email: 'participant@udaan.org',
    password: 'Password123!',
    role: 'participant',
    phone: '+91 98765 43215',
    organization: 'IIT Delhi',
    emailVerified: true,
    isVerified: true,
  });

  const participant2 = await User.create({
    name: 'Vikram Singh',
    email: 'vikram@udaan.org',
    password: 'Password123!',
    role: 'participant',
    phone: '+91 98765 43216',
    organization: 'BITS Pilani',
    emailVerified: true,
    isVerified: true,
  });

  const events = await Event.create([
    {
      title: 'UDAAN 24H National Hackathon',
      description:
        'Build bold, high-impact software and AI prototypes in 24 hours. Compete with top student innovators across tracks in FinTech, ClimateTech, and Campus AI.',
      category: 'Hackathon',
      venue: 'Main Innovation Arena, Block A',
      date: new Date('2026-12-28T09:00:00Z'),
      endDate: new Date('2026-12-29T12:00:00Z'),
      registrationDeadline: new Date('2026-12-27T23:59:00Z'),
      registrationType: 'team',
      minTeamSize: 2,
      maxTeamSize: 4,
      maxParticipants: 60,
      rules: [
        'Teams must consist of 2 to 4 members.',
        'All code must be written during the 24-hour hackathon window.',
        'Open-source libraries and public APIs are permitted.',
        'Bring your own laptops and valid college ID.',
      ],
      schedule: [
        { title: 'Check-in & Opening Keynote', time: '09:00 AM', venue: 'Main Auditorium', description: 'Problem statement reveal' },
        { title: 'Hacking Begins', time: '10:30 AM', venue: 'Block A Arena', description: 'Mentor office hours open' },
        { title: 'Midnight Pitch Check', time: '11:59 PM', venue: 'Block A Arena', description: 'Progress checkpoint' },
        { title: 'Final Jury Demo', time: '10:00 AM (Day 2)', venue: 'Main Auditorium', description: 'Top 10 teams present' },
      ],
      rounds: [
        { name: 'Round 1: Idea & Prototype', description: 'Initial architecture & MVP review', status: 'upcoming', scheduledAt: 'Dec 28, 04:00 PM', venue: 'Arena Pods' },
        { name: 'Round 2: Final Jury Pitch', description: 'Live 5-minute product demo', status: 'upcoming', scheduledAt: 'Dec 29, 10:00 AM', venue: 'Main Auditorium' },
      ],
      manager: manager1._id,
      volunteers: [
        { user: volunteer1._id, responsibility: 'Registration Desk & QR Check-in' },
        { user: volunteer2._id, responsibility: 'Arena Hardware & Power Support' },
      ],
      accentColor: '#f59e0b',
      status: 'upcoming',
      createdBy: admin._id,
    },
    {
      title: 'CodeSprint Algorithmic Arena',
      description:
        'A high-velocity competitive programming battle testing data structures, graph algorithms, and dynamic programming under pressure.',
      category: 'Technical',
      venue: 'CS Lab Complex 3',
      date: new Date('2026-12-27T14:00:00Z'),
      registrationDeadline: new Date('2026-12-27T10:00:00Z'),
      registrationType: 'individual',
      minTeamSize: 1,
      maxTeamSize: 1,
      maxParticipants: 120,
      rules: [
        'Individual participation only.',
        'Languages allowed: C++, Java, Python, Go.',
        'Plagiarism or AI code generation results in immediate disqualification.',
      ],
      schedule: [
        { title: 'System Setup & Verification', time: '01:30 PM', venue: 'CS Lab 3', description: 'Seat allocation' },
        { title: 'Qualifier Contest', time: '02:00 PM', venue: 'CS Lab 3', description: '90-minute sprint' },
        { title: 'Finals', time: '04:30 PM', venue: 'CS Lab 3', description: 'Top 25 compete' },
      ],
      rounds: [
        { name: 'Qualifier Sprint', description: '5 algorithmic problems in 90 mins', status: 'upcoming', scheduledAt: 'Dec 27, 02:00 PM', venue: 'CS Lab 3' },
        { name: 'Grand Finale', description: '4 hard problems in 120 mins', status: 'upcoming', scheduledAt: 'Dec 27, 04:30 PM', venue: 'CS Lab 3' },
      ],
      manager: manager1._id,
      volunteers: [{ user: volunteer1._id, responsibility: 'Lab Entry QR Verification' }],
      accentColor: '#3b82f6',
      status: 'upcoming',
      createdBy: admin._id,
    },
    {
      title: 'Rhythm & Soul: Battle of Bands',
      description:
        'UDAAN flagship cultural night! College bands and solo acoustic acts light up the open-air amphitheater.',
      category: 'Cultural',
      venue: 'Open-Air Amphitheater',
      date: new Date('2026-12-29T18:00:00Z'),
      registrationDeadline: new Date('2026-12-28T18:00:00Z'),
      registrationType: 'team',
      minTeamSize: 3,
      maxTeamSize: 8,
      maxParticipants: 25,
      rules: [
        'Each band gets 12 minutes including soundcheck.',
        'Drum kit and amplifiers will be provided on stage.',
        'Original compositions earn bonus points.',
      ],
      schedule: [
        { title: 'Soundcheck Slots', time: '04:00 PM', venue: 'Amphitheater', description: 'Backstage reporting' },
        { title: 'Live Performances', time: '06:00 PM', venue: 'Amphitheater', description: 'Main stage show' },
      ],
      rounds: [
        { name: 'Stage Showcase', description: 'Live performance before celebrity judges', status: 'upcoming', scheduledAt: 'Dec 29, 06:00 PM', venue: 'Amphitheater' },
      ],
      manager: manager2._id,
      volunteers: [{ user: volunteer2._id, responsibility: 'Backstage Band Coordination' }],
      accentColor: '#ec4899',
      status: 'upcoming',
      createdBy: admin._id,
    },
    {
      title: 'GenAI & Agentic Systems Workshop',
      description:
        'Hands-on masterclass on building production LLM agents, tool calling, and retrieval pipelines. Free for all verified UDAAN participants.',
      category: 'Workshop',
      venue: 'Seminar Hall B2',
      date: new Date('2026-12-26T11:00:00Z'),
      registrationDeadline: new Date('2026-12-26T09:00:00Z'),
      registrationType: 'individual',
      minTeamSize: 1,
      maxTeamSize: 1,
      maxParticipants: 150,
      rules: [
        'Bring your laptop with Node.js or Python installed.',
        'Certificates will be issued to checked-in attendees only.',
      ],
      schedule: [
        { title: 'Keynote & Architecture', time: '11:00 AM', venue: 'Seminar Hall B2', description: 'Agentic workflows' },
        { title: 'Hands-on Lab', time: '12:15 PM', venue: 'Seminar Hall B2', description: 'Live build session' },
      ],
      rounds: [
        { name: 'Single Session', description: 'Interactive 3-hour workshop', status: 'upcoming', scheduledAt: 'Dec 26, 11:00 AM', venue: 'Seminar Hall B2' },
      ],
      manager: manager1._id,
      volunteers: [{ user: volunteer1._id, responsibility: 'Attendance & Certificate Desk' }],
      accentColor: '#10b981',
      status: 'upcoming',
      createdBy: admin._id,
    },
    {
      title: 'B-Plan Startup Pitch',
      description:
        'Pitch your startup venture to angel investors and founders. Win seed grants and incubation mentorship.',
      category: 'Management',
      venue: 'Executive Boardroom 1',
      date: new Date('2026-12-28T14:00:00Z'),
      registrationDeadline: new Date('2026-12-27T20:00:00Z'),
      registrationType: 'both',
      minTeamSize: 1,
      maxTeamSize: 3,
      maxParticipants: 40,
      rules: [
        'Pitch deck must not exceed 10 slides.',
        '7 minutes pitch + 3 minutes Q&A.',
      ],
      schedule: [
        { title: 'Deck Submission', time: '01:00 PM', venue: 'Boardroom 1', description: 'USB/Cloud check' },
        { title: 'Investor Pitching', time: '02:00 PM', venue: 'Boardroom 1', description: 'Panel evaluation' },
      ],
      rounds: [
        { name: 'Elevator Pitch', description: '3-min screening', status: 'upcoming', scheduledAt: 'Dec 28, 02:00 PM', venue: 'Boardroom 1' },
        { name: 'Boardroom Finals', description: 'Full deck + financials', status: 'upcoming', scheduledAt: 'Dec 28, 05:00 PM', venue: 'Boardroom 1' },
      ],
      manager: manager2._id,
      volunteers: [{ user: volunteer2._id, responsibility: 'Timer & Jury Assistance' }],
      accentColor: '#8b5cf6',
      status: 'upcoming',
      createdBy: admin._id,
    },
  ]);

  // Create sample registrations with QR codes and payments
  const reg1 = new Registration({
    event: events[0]._id,
    user: participant1._id,
    registrationType: 'team',
    teamName: 'SkyForge AI',
    teamMembers: [
      { name: 'Riya Kapoor', email: 'riya@iitd.ac.in', phone: '9876500001', role: 'ML Engineer' },
      { name: 'Devansh Joshi', email: 'devansh@iitd.ac.in', phone: '9876500002', role: 'Frontend' },
    ],
    status: 'confirmed',
  });
  reg1.qrToken = generateQrToken(reg1._id, events[0]._id, participant1._id);
  reg1.qrCodeDataUrl = await generateQrDataUrl(reg1.qrToken);
  await reg1.save();

  const reg2 = new Registration({
    event: events[1]._id,
    user: participant2._id,
    registrationType: 'individual',
    status: 'confirmed',
  });
  reg2.qrToken = generateQrToken(reg2._id, events[1]._id, participant2._id);
  reg2.qrCodeDataUrl = await generateQrDataUrl(reg2.qrToken);
  await reg2.save();

  const reg3 = new Registration({
    event: events[3]._id,
    user: participant1._id,
    registrationType: 'individual',
    status: 'confirmed',
  });
  reg3.qrToken = generateQrToken(reg3._id, events[3]._id, participant1._id);
  reg3.qrCodeDataUrl = await generateQrDataUrl(reg3.qrToken);
  await reg3.save();

  await Notification.create([
    {
      title: 'Welcome to UDAAN 2026!',
      message:
        'Registrations are officially open across Technical, Hackathon, Cultural, and Management events. Grab your QR passes early!',
      type: 'announcement',
      targetRole: 'all',
      createdBy: admin._id,
    },
    {
      title: 'Volunteer Briefing at 8:30 AM',
      message:
        'All assigned volunteers are requested to report at the Main Gate Registration Desk 30 minutes prior to event kickoff.',
      type: 'announcement',
      targetRole: 'volunteer',
      createdBy: admin._id,
    },
    {
      title: 'QR Attendance Desk Open',
      message:
        'Volunteers and Event Managers can scan participant QR passes from the QR Attendance tab.',
      type: 'system',
      targetRole: 'event_manager',
      createdBy: admin._id,
    },
  ]);

  console.log('Seed completed! Demo accounts created with password: Password123!');
}

// Allow running directly via `npm run seed`
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  connectDB()
    .then(async () => {
      await seedDatabaseIfEmpty();
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
