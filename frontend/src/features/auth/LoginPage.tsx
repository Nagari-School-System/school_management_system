import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, Eye, EyeOff, GraduationCap, Loader2, ShieldCheck } from "lucide-react";
import { AxiosError } from "axios";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import type { ApiError, TokenPair } from "../../types";

export function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const setSession = useAuthStore((state) => state.setSession);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const location = useLocation();
  const destination = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;

  if (user) return <Navigate to="/dashboard" replace />;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await api.post<TokenPair>("/token/", { username: username.trim(), password });
      setSession(response.data.user, response.data.access, response.data.refresh);
      const returnPath = destination?.pathname?.startsWith("/") ? `${destination.pathname}${destination.search ?? ""}` : "/dashboard";
      navigate(returnPath, { replace: true });
    } catch (err) {
      const status = (err as AxiosError<ApiError>).response?.status;
      setError(status === 401 ? "That username or password doesn’t look right. Try again." : "We couldn’t reach the school portal. Check your connection and try again.");
    } finally { setSubmitting(false); }
  };

  return <main className="auth-page">
    <section className="auth-showcase">
      <Link className="brand auth-brand" to="/login"><span className="brand-mark">N</span><span className="brand-copy"><strong>Nagari</strong><small>School portal</small></span></Link>
      <div className="auth-showcase-content"><span className="auth-kicker"><GraduationCap size={16} /> THE NAGARI COMMUNITY</span><h1>Where every school day <em>comes together.</em></h1><p>A thoughtful home for learning, planning, and the people who make it all happen.</p><div className="auth-feature-row"><span><ShieldCheck size={16} /> Private by design</span><span><GraduationCap size={16} /> Made for your school</span></div></div>
      <div className="auth-constellation" aria-hidden="true"><div className="auth-constellation-core"><GraduationCap size={46} strokeWidth={1.4} /></div><span className="auth-orbit-word orbit-learn">Learn</span><span className="auth-orbit-word orbit-connect">Connect</span><span className="auth-orbit-word orbit-grow">Grow</span></div>
      <span className="auth-showcase-footer">NAGARI SCHOOL MANAGEMENT</span>
    </section>
    <section className="auth-panel-wrap"><form className="auth-panel" onSubmit={submit}>
      <span className="eyebrow">Your school, in one place</span><h2>Welcome back<span className="auth-title-dot">.</span></h2><p className="auth-intro">Sign in with the account provided by your school.</p>
      <label className="field-label" htmlFor="username">Username</label><input className="text-input" id="username" name="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your username" autoComplete="username" autoCapitalize="none" required />
      <label className="field-label password-label" htmlFor="password">Password</label><div className="password-field"><input className="text-input" id="password" name="password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" autoComplete="current-password" required /><button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((show) => !show)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
      {error && <div className="notice-card notice-error login-error" role="alert"><AlertCircle size={17} />{error}</div>}
      <button className="button button-primary sign-in-button" type="submit" disabled={submitting}>{submitting ? <><Loader2 size={17} className="spin" /> Signing in…</> : <>Continue <ArrowRight size={17} /></>}</button>
      <p className="login-help">Need help signing in? <span>Contact your school administrator.</span></p>
      <div className="login-privacy"><ShieldCheck size={15} /><span>Your account and school information are protected.</span></div>
    </form></section>
  </main>;
}
