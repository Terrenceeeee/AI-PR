import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { UsersService } from '../../users/users.service';
import { AuthenticatedUser, JwtPayload } from '../auth.types';

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
<<<<<<< HEAD
    const authorization = request.headers.authorization;
    const [type, token, extra] = authorization?.trim().split(/\s+/) ?? [];

    if (type?.toLowerCase() !== 'bearer' || !token || extra !== undefined) {
=======
    const token = this.extractBearerToken(request);

    if (!token) {
>>>>>>> 9bbe73b85c5cf8a48d07a0922efbd814b09ca491
      throw new UnauthorizedException('Authentication token is required');
    }

    let payload: JwtPayload;
<<<<<<< HEAD
=======

>>>>>>> 9bbe73b85c5cf8a48d07a0922efbd814b09ca491
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Authentication token is invalid or expired');
    }

<<<<<<< HEAD
    if (typeof payload.sub !== 'string') {
=======
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.role !== 'string'
    ) {
>>>>>>> 9bbe73b85c5cf8a48d07a0922efbd814b09ca491
      throw new UnauthorizedException('Authentication token payload is invalid');
    }

    const user = await this.usersService.findById(payload.sub);
<<<<<<< HEAD
=======

>>>>>>> 9bbe73b85c5cf8a48d07a0922efbd814b09ca491
    if (!user) {
      throw new UnauthorizedException('Authenticated user no longer exists');
    }

    request.user = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      createdAt: user.createdAt,
    };

    return true;
  }
<<<<<<< HEAD
=======

  private extractBearerToken(request: Request): string | undefined {
    const authorization = request.headers.authorization;

    if (!authorization) {
      return undefined;
    }

    const [type, token, extra] = authorization.trim().split(/\s+/);

    if (type?.toLowerCase() !== 'bearer' || !token || extra !== undefined) {
      return undefined;
    }

    return token;
  }
>>>>>>> 9bbe73b85c5cf8a48d07a0922efbd814b09ca491
}
