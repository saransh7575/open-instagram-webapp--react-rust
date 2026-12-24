import { X } from 'lucide-react';
import { useState } from 'react';
import type {
  Collection,
  ConversationSummary,
  NotificationItem,
  StoryRingGroup,
  UserSession,
} from '../../shared/types';
import { rpc } from '../lib/rpc';

interface AuthResult {
  token: string;
  user: UserSession;
  collections: Collection[];
  conversations: ConversationSummary[];
  notifications: NotificationItem[];
  stories: StoryRingGroup[];
}

interface AuthModalProps {
  initialMode: 'signin' | 'signup';
  onClose: () => void;
  onSuccess: (payload: AuthResult) => void;
}

export function AuthModal({ initialMode, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDemo = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await rpc.call<AuthResult>('auth.demo');
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo session.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await rpc.call<AuthResult>(
        mode === 'signin' ? 'auth.login' : 'auth.register',
        mode === 'signin' ? { email, password } : { name, handle, email, password }
      );
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'signin' ? 'Sign in to OpenInstagram' : 'Sign up for OpenInstagram'}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-[var(--bg-app)] border border-[var(--border-hairline)] p-7 shadow-2xl relative"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center space-y-2 mb-6">
          <h2 className="font-display italic font-bold text-3xl tracking-tight text-[var(--ink-primary)]">
            OpenInstagram
          </h2>
          <p className="text-sm text-[var(--ink-secondary)]">
            {mode === 'signin'
              ? 'Sign in to like, comment, share stories, and message friends.'
              : 'Create your account to share photos and moments.'}
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleDemo}
          className="w-full h-10 rounded-lg bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-sm font-semibold transition-colors mb-4"
        >
          {loading ? 'Signing in...' : 'Continue as @saransh (Demo)'}
        </button>

        <div className="flex items-center gap-3 my-4 text-xs text-[var(--ink-secondary)]">
          <span className="h-px flex-1 bg-[var(--border-hairline)]" />
          <span>or</span>
          <span className="h-px flex-1 bg-[var(--border-hairline)]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                aria-label="Full name"
                className="w-full h-10 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 text-sm focus:outline-none focus:border-[#0095F6]"
              />
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="Username (optional)"
                aria-label="Username"
                className="w-full h-10 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 text-sm focus:outline-none focus:border-[#0095F6]"
              />
            </>
          )}
          <input
            type="text"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={mode === 'signin' ? 'Email or username' : 'Email address'}
            aria-label="Email or username"
            className="w-full h-10 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 text-sm focus:outline-none focus:border-[#0095F6]"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            aria-label="Password"
            className="w-full h-10 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 text-sm focus:outline-none focus:border-[#0095F6]"
          />

          {error && <p className="text-xs text-[#FF3040] font-medium">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 rounded-lg bg-[var(--ink-primary)] text-[var(--bg-app)] text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {mode === 'signin' ? 'Log in' : 'Sign up'}
          </button>
        </form>

        <p className="text-center text-xs text-[var(--ink-secondary)] mt-5">
          {mode === 'signin' ? "Don't have an account? " : 'Have an account? '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'signin' ? 'signup' : 'signin');
              setError(null);
            }}
            className="font-semibold text-[#0095F6] hover:underline"
          >
            {mode === 'signin' ? 'Sign up' : 'Log in'}
          </button>
        </p>
      </div>
    </div>
  );
}
