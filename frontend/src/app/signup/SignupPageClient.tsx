'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Terminal,
  KeyRound,
  Mail,
  ArrowRight,
  Loader2,
  User,
  BookOpen,
  CalendarCheck,
  MailCheck,
  RotateCcw,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  MessageSquare,
  Phone,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { CollegeSelect } from '@/components/ui/CollegeSelect';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { passwordPolicyError } from '@/lib/validation';
import { PasswordRules } from '@/components/auth/PasswordRules';

type CommunityLink = {
  platform: string;
  url: string;
};

const fallbackCommunityLinks: CommunityLink[] = [
  { platform: 'Discord', url: 'https://discord.gg/VdsX64E5E' },
  { platform: 'WhatsApp', url: 'https://chat.whatsapp.com/KLOHfAjbu91IP5C9SqPnP2' },
];

export default function SignupPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { sendSignupOtp, verifySignupOtp, resendOtp, user, profile, loading: authLoading } = useAuth();

  const redirectParam = searchParams ? searchParams.get('redirect') || searchParams.get('from') : null;
  const stayForChannels = useRef(false);

  // Form State (Step 1)
  const BRANCHES = [
    'AIML',
    'Cyber Security',
    'ECE',
    'CSE'
  ];

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [college, setCollege] = useState('MIET');
  const [branch, setBranch] = useState('');
  const [year, setYear] = useState('2027');

  // Flow State
  const [step, setStep] = useState<'form' | 'otp' | 'channels'>('form');
  const [communityLinks, setCommunityLinks] = useState<CommunityLink[]>(fallbackCommunityLinks);
  const [verifiedRole, setVerifiedRole] = useState<string | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpInputsRef = useRef<(HTMLInputElement | null)[]>([]);

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // If already authenticated, redirect to appropriate destination
  useEffect(() => {
    if (stayForChannels.current || step === 'channels') return;
    if (!authLoading && user) {
      if (redirectParam && redirectParam.startsWith('/')) {
        router.replace(redirectParam);
      } else if (profile?.role === 'admin' || profile?.role === 'organizer') {
        router.replace('/admin');
      } else {
        router.replace('/dashboard');
      }
    }
  }, [user, profile, authLoading, redirectParam, router, step]);

  useEffect(() => {
    if (step !== 'channels') return;
    let cancelled = false;
    api<{ ok: boolean; links: CommunityLink[] }>('/events/community-links')
      .then((data) => {
        if (cancelled || !data?.links?.length) return;
        const channels = data.links.filter((link) => {
          const platform = link.platform.toLowerCase();
          return platform.includes('whatsapp') || platform.includes('discord') || platform.includes('telegram');
        });
        setCommunityLinks(channels.length > 0 ? channels : data.links);
      })
      .catch(() => {
        if (!cancelled) setCommunityLinks(fallbackCommunityLinks);
      });
    return () => {
      cancelled = true;
    };
  }, [step]);

  // Resend cooldown timer
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [resendCooldown]);

  // Step 1: Send OTP
  const handleInitiateSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password || !fullName || !college || !branch) {
      setErrorMsg('Please fill out all required fields.');
      return;
    }
    const passwordError = passwordPolicyError(password);
    if (passwordError) {
      setErrorMsg(passwordError);
      return;
    }

    setErrorMsg('');
    setSuccessMsg('');
    setIsSubmitting(true);

    try {
      await sendSignupOtp({
        email: cleanEmail,
        password,
        fullName: fullName.trim(),
        college: college.trim(),
        branch: branch.trim(),
        year,
      });

      setStep('otp');
      setResendCooldown(60);
      setSuccessMsg('Verification code sent to your email!');
      // Focus first OTP input
      setTimeout(() => {
        otpInputsRef.current[0]?.focus();
      }, 100);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send verification code.';
      setErrorMsg(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step 2: Handle OTP input change
  const handleOtpChange = (index: number, value: string) => {
    // Only accept numbers
    const cleanVal = value.replace(/\D/g, '');
    const newDigits = [...otpDigits];

    if (cleanVal.length > 1) {
      // User pasted multiple digits
      const pasted = cleanVal.slice(0, 6).split('');
      for (let i = 0; i < 6; i++) {
        newDigits[i] = pasted[i] || '';
      }
      setOtpDigits(newDigits);
      const nextIndex = Math.min(pasted.length, 5);
      otpInputsRef.current[nextIndex]?.focus();
    } else {
      newDigits[index] = cleanVal;
      setOtpDigits(newDigits);
      if (cleanVal && index < 5) {
        otpInputsRef.current[index + 1]?.focus();
      }
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasteData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasteData) return;

    const newDigits = ['', '', '', '', '', ''];
    for (let i = 0; i < pasteData.length; i++) {
      newDigits[i] = pasteData[i];
    }
    setOtpDigits(newDigits);
    const nextIndex = Math.min(pasteData.length, 5);
    otpInputsRef.current[nextIndex]?.focus();
  };

  // Step 2: Verify OTP
  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const enteredOtp = otpDigits.join('').trim();
    if (enteredOtp.length !== 6) {
      setErrorMsg('Please enter all 6 digits of the verification code.');
      return;
    }

    setErrorMsg('');
    setSuccessMsg('');
    setIsSubmitting(true);

    try {
      stayForChannels.current = true;
      const cleanEmail = email.trim().toLowerCase();
      const verifiedProfile = await verifySignupOtp(cleanEmail, enteredOtp);
      setVerifiedRole(verifiedProfile?.role || 'student');
      setSuccessMsg('Account verified. Join a community channel to get started.');
      setStep('channels');
      setIsSubmitting(false);
    } catch (err) {
      stayForChannels.current = false;
      const message = err instanceof Error ? err.message : 'Invalid verification code. Please try again.';
      setErrorMsg(message);
      setIsSubmitting(false);
    }
  };

  // Resend OTP
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || isResending) return;
    setErrorMsg('');
    setSuccessMsg('');
    setIsResending(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      await resendOtp(cleanEmail, 'signup');
      setResendCooldown(60);
      setSuccessMsg('A fresh verification code was sent to your email.');
      setOtpDigits(['', '', '', '', '', '']);
      otpInputsRef.current[0]?.focus();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to resend code.';
      setErrorMsg(message);
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="tech-grid min-h-screen flex items-center justify-center py-20 px-4">
      <div className="w-full max-w-lg">
        {/* Logo/Branding Header */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 group mb-4">
            <div className="flex size-10 items-center justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/30">
              <Terminal className="size-5 text-emerald-400" />
            </div>
            <span className="font-mono text-xl font-bold tracking-tight text-white">
              Campus<span className="text-emerald-500 font-sans">Coder</span>
            </span>
          </Link>
          <h1 className="text-xl font-bold text-white font-mono">
            {step === 'form' ? 'Create your account' : step === 'otp' ? 'Verify your email' : 'Join the community'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {step === 'form'
              ? 'Join the community, participate in workshops, and showcase projects.'
              : step === 'otp'
                ? `Enter the 6-digit code sent to ${email}`
                : 'Your account is ready. Hop into WhatsApp or Discord to meet the campus.'}
          </p>
        </div>

        {/* Signup Card */}
        <Card hoverEffect={false} className="border-emerald-500/10 p-8">
          {errorMsg && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-xs px-4 py-3 rounded-lg mb-6 font-mono">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs px-4 py-3 rounded-lg mb-6 font-mono flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {step === 'channels' ? (
            <div className="space-y-5">
              <div className="text-center">
                <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
                  <CheckCircle2 className="size-7" />
                </div>
                <p className="text-sm font-semibold text-white">You&apos;re in, {fullName.split(' ')[0] || 'coder'}.</p>
                <p className="mt-1 text-xs text-slate-400">Pick a channel. Both stay open after you continue.</p>
              </div>
              <div className="space-y-3">
                {communityLinks.map((link) => {
                  const platform = link.platform.toLowerCase();
                  const isDiscord = platform.includes('discord');
                  const isWhatsApp = platform.includes('whatsapp');
                  return (
                    <a
                      key={link.platform}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0c1424] px-4 py-3 transition-colors hover:border-emerald-400/40"
                    >
                      <span className="flex items-center gap-3 text-sm font-medium text-white">
                        <span className={`flex size-9 items-center justify-center rounded-full ${isDiscord ? 'bg-[#5865F2]/20 text-[#8ea0ff]' : 'bg-emerald-500/15 text-emerald-300'}`}>
                          {isDiscord ? <MessageSquare className="size-4" /> : <Phone className="size-4" />}
                        </span>
                        {isWhatsApp ? 'WhatsApp' : isDiscord ? 'Discord' : link.platform}
                      </span>
                      <span className="text-xs font-semibold text-emerald-300">Join</span>
                    </a>
                  );
                })}
              </div>
              <Button
                type="button"
                variant="primary"
                className="w-full"
                onClick={() => {
                  if (redirectParam && redirectParam.startsWith('/')) {
                    router.push(redirectParam);
                  } else if (verifiedRole === 'admin' || verifiedRole === 'organizer') {
                    router.push('/admin');
                  } else {
                    router.push('/dashboard');
                  }
                  router.refresh();
                }}
              >
                Continue to dashboard <ArrowRight className="size-4" />
              </Button>
            </div>
          ) : step === 'form' ? (
            /* STEP 1: Registration Form */
            <form onSubmit={handleInitiateSignup} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Full Name */}
                <div>
                  <label
                    htmlFor="page-full-name"
                    className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2"
                  >
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-500" />
                    <input
                      id="page-full-name"
                      type="text"
                      required
                      placeholder="Rahul Sharma"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500/50 transition-colors"
                    />
                  </div>
                </div>

                {/* Email field */}
                <div>
                  <label
                    htmlFor="page-college-email"
                    className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2"
                  >
                    College Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-500" />
                    <input
                      id="page-college-email"
                      type="email"
                      required
                      placeholder="name@college.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500/50 transition-colors"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Password field */}
                <div>
                  <label
                    htmlFor="page-password"
                    className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-500" />
                    <input
                      id="page-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="••••••••"
                      value={password}
                      autoComplete="new-password"
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-10 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500/50 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((current) => !current)}
                      className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-white"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <PasswordRules password={password} />
                </div>

                {/* Graduation Year */}
                <div>
                  <label
                    htmlFor="page-graduation-year"
                    className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2"
                  >
                    Graduation Year
                  </label>
                  <div className="relative">
                    <CalendarCheck className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-500" />
                    <select
                      id="page-graduation-year"
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500/50 transition-colors appearance-none"
                    >
                      <option value="2027">2027</option>
                      <option value="2028">2028</option>
                      <option value="2029">2029</option>
                      <option value="2030">2030</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* College */}
                <CollegeSelect
                  id="page-college-name"
                  value={college}
                  onChange={setCollege}
                  showLabel
                  label="College Name"
                  required
                />

                {/* Branch */}
                <div>
                  <label
                    htmlFor="page-branch-department"
                    className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2"
                  >
                    Branch/Department
                  </label>
                  <div className="relative">
                    <BookOpen className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-500" />
                    <select
                      id="page-branch-department"
                      required
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500/50 transition-colors appearance-none"
                    >
                      <option value="">Select your branch</option>
                      {BRANCHES.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Submit button */}
              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  className="w-full flex items-center justify-center gap-2"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Sending verification code...
                    </>
                  ) : (
                    <>
                      Get Verification Code <ArrowRight className="size-4" />
                    </>
                  )}
                </Button>
              </div>
            </form>
          ) : (
            /* STEP 2: OTP Verification */
            <form onSubmit={handleVerifyOtp} className="space-y-6">
              <div className="text-center py-2">
                <div className="inline-flex items-center justify-center size-14 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 mb-3">
                  <MailCheck className="size-7" />
                </div>
                <p className="text-xs text-slate-300">
                  We sent a 6-digit verification code to:
                </p>
                <p className="font-mono text-sm font-semibold text-emerald-400 mt-0.5">{email}</p>
              </div>

              {/* 6 Digit Inputs */}
              <div>
                <label className="block text-center text-xs font-mono uppercase tracking-wider text-slate-400 mb-3">
                  Enter 6-Digit Code
                </label>
                <div className="flex items-center justify-center gap-2 sm:gap-3">
                  {otpDigits.map((digit, index) => (
                    <input
                      key={index}
                      ref={(el) => {
                        otpInputsRef.current[index] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleOtpChange(index, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(index, e)}
                      onPaste={handleOtpPaste}
                      className="size-11 sm:size-12 text-center font-mono text-lg sm:text-xl font-bold bg-slate-950 border border-slate-800 rounded-lg text-emerald-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                    />
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-3 pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  className="w-full flex items-center justify-center gap-2"
                  disabled={isSubmitting || otpDigits.join('').length !== 6}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Verifying & Signing In...
                    </>
                  ) : (
                    <>
                      Verify & Complete Sign Up <ArrowRight className="size-4" />
                    </>
                  )}
                </Button>

                <div className="flex items-center justify-between text-xs pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStep('form');
                      setErrorMsg('');
                      setSuccessMsg('');
                    }}
                    className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    <ArrowLeft className="size-3.5" /> Edit details
                  </button>

                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={resendCooldown > 0 || isResending}
                    className={`inline-flex items-center gap-1.5 font-mono ${
                      resendCooldown > 0 || isResending
                        ? 'text-slate-500 cursor-not-allowed'
                        : 'text-emerald-400 hover:text-emerald-300 hover:underline'
                    }`}
                  >
                    <RotateCcw className={`size-3.5 ${isResending ? 'animate-spin' : ''}`} />
                    {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {step !== 'channels' && (
          <div className="text-center mt-6 pt-6 border-t border-slate-900">
            <p className="text-xs text-slate-400">
              Already have an account?{' '}
              <Link href="/login" className="text-emerald-400 hover:underline">
                Sign in instead &rarr;
              </Link>
            </p>
          </div>
          )}
        </Card>

        {/* Back link */}
        <div className="text-center mt-6">
          <Link href="/" className="text-xs text-slate-500 hover:text-slate-400">
            &larr; Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
