import mongoose, { Schema } from 'mongoose';
import bcrypt from 'bcryptjs';
import { IUserDocument } from '../interfaces';
import { MEMBERSHIP_STATUS, USER_ROLES, PASSWORD } from '../constants';

const userSchema = new Schema<IUserDocument>(
  {
    isDemo: { type: Boolean, immutable: true },
    demoOwnerId: { type: Schema.Types.ObjectId, immutable: true },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: [true, 'Workspace is required'],
      immutable: true,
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
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [PASSWORD.MIN_LENGTH, `Password must be at least ${PASSWORD.MIN_LENGTH} characters`],
      maxlength: [PASSWORD.MAX_LENGTH, `Password cannot exceed ${PASSWORD.MAX_LENGTH} characters`],
      select: false,
    },
    role: {
      type: String,
      enum: Object.values(USER_ROLES),
      required: true,
      default: USER_ROLES.SALES,
    },
    membershipStatus: {
      type: String,
      enum: Object.values(MEMBERSHIP_STATUS),
      required: true,
      default: MEMBERSHIP_STATUS.ACTIVE,
    },
    pendingInvitationId: {
      type: Schema.Types.ObjectId,
      ref: 'Invitation',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret['password'] = undefined;
        ret['membershipStatus'] = undefined;
        ret['pendingInvitationId'] = undefined;
        ret['__v'] = undefined;
        return ret;
      },
    },
  }
);

userSchema.index({ workspaceId: 1 });
userSchema.index({ demoOwnerId: 1 }, { partialFilterExpression: { isDemo: true } });

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.password);
};

export const User = mongoose.model<IUserDocument>('User', userSchema);
