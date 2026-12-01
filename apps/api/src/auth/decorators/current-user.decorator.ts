import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthenticatedRequest } from '../guards/jwt-auth.guard';

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
<<<<<<< HEAD
  if (!request.user) {
    throw new UnauthorizedException('Authenticated user is unavailable');
  }
=======

  if (!request.user) {
    throw new UnauthorizedException('Authenticated user is unavailable');
  }

>>>>>>> 9bbe73b85c5cf8a48d07a0922efbd814b09ca491
  return request.user;
});
