import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { AxiosError } from "axios";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import type { ApiError, TokenPair } from "../../types";
import { Campus } from "./Campus";
import { ThemeToggle } from "../../components/ThemeToggle";
import "./login.css";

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
      const firstSignIn = setSession(response.data.user, response.data.access, response.data.refresh);
      const returnPath = destination?.pathname?.startsWith("/") ? `${destination.pathname}${destination.search ?? ""}` : "/dashboard";
      navigate(returnPath, { replace: true, state: firstSignIn ? { firstSignIn: true } : null });
    } catch (err) {
      const status = (err as AxiosError<ApiError>).response?.status;
      setError(status === 401 ? "That username or password doesn’t look right. Try again." : "We couldn’t reach the school portal. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="ng-signin">
      <ThemeToggle />
      <Campus />
      <form onSubmit={submit} aria-describedby={error ? "signin-error" : undefined}>
        <h1>Sign in to Nagari</h1>
        <p>Use the account provided by your school.</p>
        <div className="ng-field">
          <label htmlFor="username">Username</label>
          <div><input id="username" name="username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" autoCapitalize="none" required /></div>
        </div>
        <div className="ng-field">
          <label htmlFor="password">Password</label>
          <div>
            <input id="password" name="password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
            <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((show) => !show)}>{showPassword ? <EyeOff size={20} /> : <Eye size={20} />}</button>
          </div>
        </div>
        {error && <div className="ng-message" id="signin-error" role="alert"><AlertCircle size={17} aria-hidden="true" /> {error}</div>}
        <button className="ng-action" type="submit" disabled={submitting} aria-busy={submitting}>
          {submitting ? <> <Loader2 size={18} className="spin" /> Signing in… </> : <> Sign in <ArrowRight size={20} /> </>}
        </button>
        <div className="ng-support"><Link to="/signup">Request access</Link></div>
      </form>
    </main>
  );
}
