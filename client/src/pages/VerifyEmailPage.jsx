import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Loader2, Mail, Clock, ShieldCheck } from 'lucide-react';
import api from '../api/client';

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token');
  const hasRequestedRef = useRef(false);

  const [status, setStatus] = useState('loading');
  const [errorCode, setErrorCode] = useState('');
  const [message, setMessage] = useState('');
  const [countdown, setCountdown] = useState(3);

  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');

  useEffect(() => {
    if (hasRequestedRef.current) return;
    hasRequestedRef.current = true;

    if (!token) {
      setStatus('error');
      setErrorCode('TOKEN_MISSING');
      setMessage('Verification token is missing. Please use the link sent to your email.');
      return;
    }

    api
      .post('/auth/verify-email', { token })
      .then((res) => {
        setStatus('success');
        setMessage(res.data.message);
      })
      .catch((err) => {
        setStatus('error');
        setErrorCode(err.response?.data?.code || 'TOKEN_INVALID');
        setMessage(err.response?.data?.message || 'Verification failed');
      });
  }, [token]);

  useEffect(() => {
    if (status !== 'success') return;
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          navigate('/login', { replace: true });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [status, navigate]);

  const handleResend = async (e) => {
    e.preventDefault();
    setResending(true);
    setResendMessage('');
    setResendError('');
    try {
      const res = await api.post('/auth/resend-verification', { email: resendEmail.trim() });
      setResendMessage(res.data.message);
    } catch (err) {
      setResendError(err.response?.data?.message || 'Could not resend verification email.');
    } finally {
      setResending(false);
    }
  };

  const isExpired = errorCode === 'TOKEN_EXPIRED';
  const isAlreadyUsed = errorCode === 'TOKEN_ALREADY_USED';

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-xl">
        {status === 'loading' && (
          <>
            <Loader2 className="w-10 h-10 text-amber-500 animate-spin mx-auto" />
            <h2 className="text-lg font-bold text-slate-900">Verifying your email...</h2>
          </>
        )}

        {status === 'success' && (
          <>
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900">Email Verified!</h2>
            <p className="text-sm text-slate-600">{message}</p>
            <p className="text-xs text-slate-400">
              Redirecting to login in {countdown}s...
            </p>
            <Link
              to="/login"
              className="inline-block w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition"
            >
              Sign In to UDAAN
            </Link>
          </>
        )}

        {status === 'error' && (
          <>
            {isExpired ? (
              <Clock className="w-12 h-12 text-amber-500 mx-auto" />
            ) : isAlreadyUsed ? (
              <ShieldCheck className="w-12 h-12 text-emerald-600 mx-auto" />
            ) : (
              <XCircle className="w-12 h-12 text-rose-500 mx-auto" />
            )}
            <h2 className="text-xl font-bold text-slate-900">
              {isExpired
                ? 'Verification Link Expired'
                : isAlreadyUsed
                  ? 'Link Already Used'
                  : 'Verification Failed'}
            </h2>
            <p className="text-sm text-slate-600">{message}</p>

            {isAlreadyUsed ? (
              <Link
                to="/login"
                className="inline-block w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition"
              >
                Sign In to UDAAN
              </Link>
            ) : (
              <form onSubmit={handleResend} className="pt-2 space-y-3 text-left">
                <p className="text-xs font-semibold text-slate-500 text-center">
                  Need a new verification link?
                </p>
                {resendMessage && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                    {resendMessage}
                  </div>
                )}
                {resendError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {resendError}
                  </div>
                )}
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    placeholder="Enter your registered email"
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={resending}
                  className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold transition disabled:opacity-60"
                >
                  {resending ? 'Sending...' : 'Resend Verification Email'}
                </button>
                <Link
                  to="/login"
                  className="block w-full text-center py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition"
                >
                  Back to Login
                </Link>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
