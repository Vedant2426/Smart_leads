import mongoose, { Schema } from 'mongoose';
import { ILeadDocument } from '../interfaces';
import { LEAD_STATUS, LEAD_SOURCE } from '../constants';

const leadSchema = new Schema<ILeadDocument>(
  {
    isDemo: { type: Boolean, immutable: true, select: false },
    demoOwnerId: { type: Schema.Types.ObjectId, immutable: true, select: false },
    demoSlot: { type: Number, immutable: true, select: false },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: [true, 'Workspace is required'],
      immutable: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator is required'],
      immutable: true,
    },
    assignedTo: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assignee is required'],
    },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email'],
    },
    status: {
      type: String,
      enum: Object.values(LEAD_STATUS),
      default: LEAD_STATUS.NEW,
    },
    source: {
      type: String,
      enum: Object.values(LEAD_SOURCE),
      required: [true, 'Source is required'],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret['__v'] = undefined;
        delete ret.isDemo;
        delete ret.demoOwnerId;
        delete ret.demoSlot;
        return ret;
      },
    },
  }
);

// Existing indexes retained for compatibility.
leadSchema.index({ name: 'text', email: 'text' });
leadSchema.index({ status: 1 });
leadSchema.index({ source: 1 });
leadSchema.index({ createdAt: -1 });

// Workspace-scoped listing and administrator queries sort by createdAt.
leadSchema.index({ workspaceId: 1, createdAt: -1 });
// Sales listing and counts filter by workspace and current assignee, then sort by createdAt.
leadSchema.index({ workspaceId: 1, assignedTo: 1, createdAt: -1 });
// Combined workspace-scoped status/source filters.
leadSchema.index({ workspaceId: 1, status: 1, source: 1 });
leadSchema.index({ workspaceId: 1, demoSlot: 1 }, {
  unique: true, partialFilterExpression: { isDemo: true },
});
leadSchema.index({ demoOwnerId: 1 }, { partialFilterExpression: { isDemo: true } });

export const Lead = mongoose.model<ILeadDocument>('Lead', leadSchema);
