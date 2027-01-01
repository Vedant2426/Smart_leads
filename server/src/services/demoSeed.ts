import { randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { LEAD_SOURCE, LEAD_STATUS, USER_ROLES } from '../constants';

const first = ['Lena', 'Oliver', 'Isla', 'Mateo', 'Amara', 'Kai', 'Zara', 'Arjun', 'Iris', 'Theo'];
const last = ['Hart', 'Reed', 'Kim', 'Foster', 'Rossi', 'Patel', 'Bennett', 'Diaz', 'Nguyen'];
const sources = Object.values(LEAD_SOURCE);
const statuses = Object.values(LEAD_STATUS);
const day = 86_400_000;

export function demoTeam(workspaceId: Types.ObjectId) {
  return ['Avery Stone', 'Maya Brooks', 'Noah Ellis', 'Priya Shah'].map((name, index) => ({
    _id: new Types.ObjectId(),
    workspaceId,
    isDemo: true,
    demoOwnerId: workspaceId,
    name,
    email: `${name.toLowerCase().replace(' ', '.')}+${workspaceId}@example.test`,
    // insertMany skips save hooks. This independent, invalid bcrypt value is
    // never usable as a password hash or returned to a client.
    password: `disabled:${randomBytes(24).toString('hex')}`,
    role: index === 0 ? USER_ROLES.ADMIN : USER_ROLES.SALES,
  }));
}

export function demoLeads(team: ReturnType<typeof demoTeam>, limit: number, now: Date) {
  const workspaceId = team[0].workspaceId;
  const midnight = Math.floor(now.getTime() / day) * day;
  // UTC day offsets: recent activity, previous comparison windows and history.
  const ages = [[0, 1, 5], [1, 2, 4], [2, 7, 12], [7, 30, 27],
    [30, 60, 20], [60, 90, 12], [90, 175, 10]].flatMap(([start, end, count]) =>
    Array.from({ length: count }, (_, i) => start + Math.floor(i * (end - start) / count)));
  return ages.slice(0, limit).map((age, i) => {
    const name = `${first[i % first.length]} ${last[i % last.length]}`;
    const createdAt = new Date(midnight - age * day +
      Math.floor(((i * 37 + 11) % 100) / 100 * (age ? day : now.getTime() - midnight)));
    return {
      isDemo: true, demoOwnerId: workspaceId, demoSlot: i, workspaceId,
      createdBy: team[0]._id,
      assignedTo: team[[1, 2, 3, 1, 0, 2, 3][i % 7]]._id,
      name, email: `${name.toLowerCase().replace(' ', '.')}@example.test`,
      status: statuses[i % statuses.length],
      source: sources[(i + Math.floor(i / 7)) % sources.length],
      createdAt, updatedAt: createdAt,
    };
  });
}
