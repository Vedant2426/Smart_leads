import mongoose, { Schema } from 'mongoose';
import { IWorkspaceDocument } from '../interfaces';
import { WORKSPACE_NAME } from '../constants';

const workspaceSchema = new Schema<IWorkspaceDocument>(
  {
    isDemo: { type: Boolean, immutable: true },
    demoSlot: { type: Number, immutable: true },
    demoUserId: { type: Schema.Types.ObjectId, immutable: true },
    demoExpiresAt: Date,
    demoState: { type: String, enum: ['provisioning', 'active', 'closing'] },
    name: {
      type: String,
      required: [true, 'Workspace name is required'],
      trim: true,
      minlength: [
        WORKSPACE_NAME.MIN_LENGTH,
        `Workspace name must be at least ${WORKSPACE_NAME.MIN_LENGTH} characters`,
      ],
      maxlength: [
        WORKSPACE_NAME.MAX_LENGTH,
        `Workspace name cannot exceed ${WORKSPACE_NAME.MAX_LENGTH} characters`,
      ],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Workspace creator is required'],
      immutable: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret['__v'] = undefined;
        return ret;
      },
    },
  }
);

workspaceSchema.index({ createdBy: 1 });
workspaceSchema.index({ demoSlot: 1 }, {
  unique: true, partialFilterExpression: { isDemo: true },
});
workspaceSchema.index({ isDemo: 1, demoExpiresAt: 1 }, { partialFilterExpression: { isDemo: true } });

export const Workspace = mongoose.model<IWorkspaceDocument>('Workspace', workspaceSchema);
