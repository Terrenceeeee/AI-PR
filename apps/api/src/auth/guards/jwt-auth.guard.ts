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
    const token = this.extractBearerToken(request);

    if (!token) {
      throw new UnauthorizedException('Authentication token is required');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Authentication token is invalid or expired');
    }

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      throw new UnauthorizedException('Authentication token payload is invalid');
    }

    const user = await this.usersService.findById(payload.sub);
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
  private extractBearerToken(request: Request): string | undefined {
    const queryToken =
      typeof request.query.access_token === 'string' ? request.query.access_token : undefined;
    if (queryToken) return queryToken;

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
}
