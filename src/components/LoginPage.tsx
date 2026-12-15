import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { AppRoleId, NavSection, RoleSessionInfo } from '../types/dashboard';

interface LoginPageProps {
  defaultTargetSection?: NavSection;
  onAuthenticated: (
    token: string | null,
    session: RoleSessionInfo,
    requestedSection?: NavSection
  ) => void;
}

export function buildAppShortcutUrl(
  section: NavSection = 'overview',
  role?: AppRoleId
): string {
  if (typeof window === 'undefined') {
    return 'https://ais-pre-wcp3z2iz625fv62n74qogx-112237249230.europe-west3.run.app';
  }
  const url = new URL(window.location.href);
  url.searchParams.set('view', section);
  if (role) {
    url.searchParams.set('role', role);
  } else {
    url.searchParams.delete('role');
  }
  return url.toString();
}

export function downloadDesktopShortcutFile(
  url: string,
  label = 'DKT Ethiopia Operations Dashboard'
) {
  const content = `[InternetShortcut]\nURL=${url}\nIconIndex=0\n`;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `${label.replace(/[^a-z0-9]+/gi, '_')}.url`;
  link.click();
  URL.revokeObjectURL(objectUrl);
}

export function LoginPage({
  defaultTargetSection,
  onAuthenticated,
}: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleCredentialsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSigningIn(true);
    try {
      const payload = JSON.stringify({ username: username.trim(), password });
      let lastRes: Response | null = null;
      let lastNetworkError: unknown = null;

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
          });
          lastRes = res;
          if (res.status === 502 || res.status === 503 || res.status === 504) {
            if (attempt < 2) {
              await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
              continue;
            }
          }
          break;
        } catch (err) {
          lastNetworkError = err;
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
            continue;
          }
        }
      }

      if (!lastRes) {
        throw lastNetworkError ?? new Error('Network error');
      }

      interface LoginResponseData {
        token?: string;
        session?: RoleSessionInfo;
        error?: string;
      }

      const rawText = await lastRes.text();
      let data: LoginResponseData | null = null;
      try {
        data = rawText ? (JSON.parse(rawText) as LoginResponseData) : null;
      } catch {
        data = null;
      }

      if (!lastRes.ok || !data?.token || !data?.session) {
        if (!data && (lastRes.status >= 500 || lastRes.status === 404)) {
          setAuthError(
            `Authentication service unavailable (HTTP ${lastRes.status}). Please wait a moment and try again.`
          );
          return;
        }
        setAuthError(data?.error || 'Invalid user name or password.');
        return;
      }

      const session = data.session;
      onAuthenticated(
        data.token,
        session,
        session.landingSection ?? defaultTargetSection
      );
    } catch {
      setAuthError('Unable to reach authentication server. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#0F172A] flex items-center justify-center p-4">
      <section
        aria-label="DKT Ethiopia Sign In"
        className="w-full max-w-[380px] bg-white border border-slate-300 rounded-md shadow-sm px-8 py-8"
      >
        {/* Centered DKT Ethiopia Logo matching attached reference layout */}
        <div className="flex flex-col items-center text-center">
          <div className="w-[162px] h-[108px] overflow-hidden bg-white mx-auto">
            <img
              src="/assets/aistudio/logo_047d1864.png"
              alt="DKT Ethiopia"
              className="max-w-none w-[358px] h-[442px] -translate-x-[84px] -translate-y-[42px] select-none pointer-events-none"
            />
          </div>

          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#ED1C24] mt-2">
            Operations &amp; Stock System
          </h1>
        </div>

        <form onSubmit={handleCredentialsLogin} className="mt-6 space-y-4">
          {authError && (
            <div
              role="alert"
              className="border border-red-200 bg-red-50 text-[#991B1B] text-xs rounded-sm px-3 py-2"
            >
              {authError}
            </div>
          )}

          <div>
            <label
              htmlFor="login-username"
              className="block text-sm font-bold text-slate-900 mb-1"
            >
              User Name:
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-400 rounded-xs bg-white text-slate-900 focus:outline-none focus:border-[#ED1C24]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-bold text-slate-900 mb-1"
            >
              Password:
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-3 pr-10 py-2 text-sm border border-slate-400 rounded-xs bg-white text-slate-900 focus:outline-none focus:border-[#ED1C24]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="pt-2 flex justify-center">
            <button
              type="submit"
              disabled={signingIn}
              className="min-w-[168px] px-6 py-2 text-sm font-semibold text-slate-900 bg-[#F1F3F5] hover:bg-[#E2E8F0] border border-slate-400 rounded-xs shadow-2xs disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {signingIn ? 'Signing in...' : 'Log In'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
