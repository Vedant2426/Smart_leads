import mongoose, { Schema } from 'mongoose';
import { IInvitationDocument } from '../interfaces';

const invitationSchema = new Schema<IInvitationDocument>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: [true, 'Workspace is required'],
      immutable: true,
    },
    invitedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Inviter is required'],
      immutable: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      maxlength: [254, 'Email cannot exceed 254 characters'],
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email'],
    },
    tokenHash: {
      type: String,
      required: [true, 'Invitation token hash is required'],
      unique: true,
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiration date is required'],
    },
    claimedAt: {
      type: Date,
      default: null,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret['tokenHash'] = undefined;
        ret['__v'] = undefined;
        return ret;
      },
    },
  }
);

invitationSchema.index({ workspaceId: 1, createdAt: -1 });
invitationSchema.index(
  { workspaceId: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { revokedAt: null },
    name: 'active_workspace_email_invitation',
  }
);
invitationSchema.index({
  workspaceId: 1,
  email: 1,
  revokedAt: 1,
  expiresAt: 1,
  acceptedAt: 1,
  claimedAt: 1,
});
invitationSchema.index({ email: 1, revokedAt: 1, expiresAt: 1 });

export const Invitation = mongoose.model<IInvitationDocument>('Invitation', invitationSchema);
