import mongoose, { Schema } from 'mongoose';
import { IWorkspaceDocument } from '../interfaces';
import { WORKSPACE_NAME } from '../constants';

const workspaceSchema = new Schema<IWorkspaceDocument>(
  {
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

export const Workspace = mongoose.model<IWorkspaceDocument>('Workspace', workspaceSchema);
