import type { AuthUser } from '../users/user.types';

// O tipo do utilizador autenticado: @CurrentUser(), AuthenticationContext e os providers seguem-no.
declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
