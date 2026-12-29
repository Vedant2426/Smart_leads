import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { User } from '../models';
import { env } from '../config/env';
import { USER_ROLES, UserRole } from '../constants';
import {
  IUserPayload,
  IAuthenticatedUser,
  IAuthResponse,
  IRegisterRequest,
  ILoginRequest,
} from '../interfaces';
import { ConflictError, UnauthorizedError } from '../utils';

export class AuthService {
  static normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  static generateToken(payload: IUserPayload): string {
    return jwt.sign(payload, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    } as jwt.SignOptions);
  }

  static verifyToken(token: string): IUserPayload {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    });

    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.id !== 'string' ||
      typeof decoded.email !== 'string' ||
      (decoded.role !== USER_ROLES.ADMIN && decoded.role !== USER_ROLES.SALES)
    ) {
      throw new UnauthorizedError('Invalid or expired token');
    }

    return {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role as UserRole,
    };
  }

  static async findAuthenticatedUser(id: string): Promise<IAuthenticatedUser | null> {
    if (!mongoose.isValidObjectId(id)) {
      return null;
    }

    const user = await User.findById(id).select('_id name email role');
    if (!user) {
      return null;
    }

    return {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };
  }

  static async register(data: IRegisterRequest): Promise<IAuthResponse> {
    const email = AuthService.normalizeEmail(data.email);

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new ConflictError('User with this email already exists');
    }

    // Public registration always creates a sales account; elevated roles are provisioned separately.
    const user = await User.create({
      name: data.name.trim(),
      email,
      password: data.password,
      role: USER_ROLES.SALES,
    });

    const tokenPayload: IUserPayload = {
      id: user._id.toString(),
      email: user.email,
      role: user.role,
    };

    const token = AuthService.generateToken(tokenPayload);

    return {
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
      },
      token,
    };
  }

  static async login(data: ILoginRequest): Promise<IAuthResponse> {
    const email = AuthService.normalizeEmail(data.email);
    const user = await User.findOne({ email }).select('+password');

    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const isMatch = await user.comparePassword(data.password);
    if (!isMatch) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const tokenPayload: IUserPayload = {
      id: user._id.toString(),
      email: user.email,
      role: user.role,
    };

    const token = AuthService.generateToken(tokenPayload);

    return {
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
      },
      token,
    };
  }
}
