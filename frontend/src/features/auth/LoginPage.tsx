import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { AxiosError } from "axios";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import type { ApiError, TokenPair } from "../../types";

export function LoginPage() {
  const [username, setUsername] = useState("");
  const [otp, setOtp] = useState("");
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
      const response = await api.post<TokenPair>("/token/", { username: username.trim(), password, otp });
      setSession(response.data.user, response.data.access, response.data.refresh);
      const returnPath = destination?.pathname?.startsWith("/") ? `${destination.pathname}${destination.search ?? ""}` : "/dashboard";
      navigate(returnPath, { replace: true });
    } catch (err) {
      const status = (err as AxiosError<ApiError>).response?.status;
      setError(status === 401 ? "Check your credentials. Privileged accounts require a fresh authenticator or recovery code." : "We couldn’t reach the school portal. Check your connection and try again.");
    } finally { setSubmitting(false); }
  };

  return <main className="auth-page editorial-auth">
    <header className="auth-header"><Link className="auth-wordmark" to="/login">Nagari<span className="wordmark-rule" aria-hidden="true" /></Link><Link to="/signup">Request access <span aria-hidden="true">↗</span></Link></header>
    <div className="auth-content">
      <section className="auth-introduction"><span className="auth-overline">NAGARI SCHOOL PORTAL</span><h1>The school day,<br />clearly kept.</h1><p>Timetables, records, notices and fees in one place for your school community.</p><div className="auth-intro-footer"><span>Student and staff access</span></div></section>
      <section className="auth-panel-wrap"><form className="auth-panel" onSubmit={submit}>
      <span className="section-kicker">WELCOME BACK</span><h2>Sign in to Nagari</h2><p className="auth-intro">Use the account provided by your school.</p>
      <label className="field-label" htmlFor="username">Username</label><input className="text-input" id="username" name="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your username" autoComplete="username" autoCapitalize="none" required />
      <label className="field-label password-label" htmlFor="password">Password</label><div className="password-field"><input className="text-input" id="password" name="password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" autoComplete="current-password" required /><button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((show) => !show)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
      <label className="field-label" htmlFor="otp">Authenticator or recovery code (leave blank if awaiting setup)</label>
      <input className="text-input" id="otp" type="password" autoComplete="one-time-code" value={otp} onChange={(event) => setOtp(event.target.value)} />
      {error && <div className="notice-card notice-error login-error" role="alert"><AlertCircle size={17} />{error}</div>}
      <button className="button button-primary sign-in-button" type="submit" disabled={submitting}>{submitting ? <><Loader2 size={17} className="spin" /> Signing in…</> : "Sign in"}</button>
      <p className="login-help" id="signin-help">New here? <Link to="/signup">Request access</Link></p>
      </form></section>
    </div>
    <footer className="auth-footer">Nagari School Portal</footer>
  </main>;
}
