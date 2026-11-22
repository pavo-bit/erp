import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const token = request.cookies.get('platform_access_token');
  const pathname = request.nextUrl.pathname;
  const isLoginPage = pathname === '/login' || pathname === '/';

  // Protect platform dashboard routes against unauthenticated or cross-portal tokens
  if (!token && pathname.startsWith('/dashboard')) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Redirect authenticated platform users away from login
  if (token && isLoginPage) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  // When visiting the platform login page, purge cross-portal and legacy auth cookies
  // to prevent browser-level cross-origin CSRF conflicts from localhost:3000
  if (isLoginPage) {
    const response = NextResponse.next();
    response.cookies.delete('access_token');
    response.cookies.delete('auth_token');
    response.cookies.delete('refresh_token');
    response.cookies.delete('school_access_token');
    response.cookies.delete('school_refresh_token');
    return response;
  }

  return NextResponse.next();
}

export const middleware = proxy;
export default proxy;

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
