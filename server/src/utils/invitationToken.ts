import crypto from 'crypto';
import { INVITATION } from '../constants';

export const generateInvitationToken = (): string =>
  crypto.randomBytes(INVITATION.TOKEN_BYTES).toString('hex');

export const hashInvitationToken = (token: string): string =>
  crypto.createHash('sha256').update(token).digest('hex');
