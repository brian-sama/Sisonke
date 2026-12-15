import React, { useState } from 'react';
import { Mail, Lock } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { SerevoCard } from '../components';

interface LoginPageProps {
  onLogin: (email: string, password: string) => Promise<void>;
  error: string | null;
  loading: boolean;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLogin, error, loading }) => {
  const reduced=useReducedMotion();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <main className="min-h-screen bg-[#FAF9F5] flex items-center justify-center p-4 sm:p-10 overflow-hidden relative font-sans">
      <div className="absolute top-0 right-0 w-96 h-96 bg-primary-mid rounded-full blur-[100px] -translate-y-1/2 translate-x-1/3 opacity-50" />
      <div className="absolute bottom-0 left-0 w-96 h-96 bg-rose-100 rounded-full blur-[100px] translate-y-1/2 -translate-x-1/3 opacity-50" />

      <motion.div className="w-full max-w-md min-w-0" initial={reduced?false:{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        <SerevoCard className="w-full p-5 sm:p-10 border-none shadow-2xl relative overflow-hidden bg-white/80 backdrop-blur-xl">
          <div className="text-center mb-8">
            <img src="/logo.png" alt="" className="w-16 h-16 mx-auto mb-3 object-contain" />
            <h1 className="text-4xl font-display font-bold text-zinc-900 tracking-tight mb-2">Serevo</h1>
            <p className="text-zinc-600 font-medium tracking-tight">Support team portal</p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onLogin(email, password);
            }}
            className="space-y-6"
          >
            <div className="space-y-2">
              <label htmlFor="admin-email" className="text-sm font-semibold text-zinc-700">
                Email
              </label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={20} />
                <input
                  id="admin-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-12 pr-6 py-4 placeholder:text-zinc-600 bg-white border border-zinc-500 rounded-2xl font-medium focus:ring-2 focus:ring-[#a81260] focus:bg-white outline-none transition-all"
                  placeholder="Email address"
                  autoComplete="email"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <label htmlFor="admin-password" className="text-sm font-semibold text-zinc-700">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={20} />
                <input
                  id="admin-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-12 pr-6 py-4 placeholder:text-zinc-600 bg-white border border-zinc-500 rounded-2xl font-medium focus:ring-2 focus:ring-[#a81260] focus:bg-white outline-none transition-all"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>
            {error && (
              <p
                role="alert"
                className="text-rose-800 text-sm font-semibold text-center bg-rose-50 border border-rose-100 rounded-2xl px-4 py-3"
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 bg-zinc-900 text-white rounded-3xl font-display font-black text-lg shadow-xl shadow-zinc-900/20 hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:scale-100"
            >
              {loading ? 'Verifying…' : 'Sign in'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-zinc-600">
            Use your Serevo staff account.
          </p>
        </SerevoCard>
      </motion.div>
    </main>
  );
};
