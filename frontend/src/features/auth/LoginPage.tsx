import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { AxiosError } from "axios";
import { Button, Field, HelpDialog, Notice } from "../../design/Controls";
import "./login.css";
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
  const destination = (
    location.state as { from?: { pathname?: string; search?: string } } | null
  )?.from;

  if (user) return <Navigate to="/dashboard" replace />;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await api.post<TokenPair>("/token/", {
        username: username.trim(),
        password,
        otp,
      });
      setSession(
        response.data.user,
        response.data.access,
        response.data.refresh,
      );
      const returnPath = destination?.pathname?.startsWith("/")
        ? `${destination.pathname}${destination.search ?? ""}`
        : "/dashboard";
      navigate(returnPath, { replace: true });
    } catch (err) {
      const status = (err as AxiosError<ApiError>).response?.status;
      setError(
        status === 401
          ? "Check your credentials. Privileged accounts require a fresh authenticator or recovery code."
          : "We couldn’t reach the school portal. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="ng-signin">
      <section className="ng-campus" aria-label="Nagari School">
        <div className="ng-wordmark">
          <img src="/book.svg" width="42" height="40" alt="" />
          Nagari
        </div>
        <div className="ng-intro">
          <h1>
            Your school day
            <br />
            starts here.
          </h1>
          <p>
            Check your timetable, follow class updates and find your school
            records.
          </p>
        </div>
        <img
          className="ng-courtyard"
          src="/courtyard.svg"
          width="800"
          height="450"
          alt=""
        />
      </section>
      <form onSubmit={submit}>
        <h2>Sign in</h2>
        <p>Use the account provided by your school.</p>
        <Field
          id="username"
          label="Username"
          name="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          required
        />
        <Field
          id="password"
          label="Password"
          name="password"
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          required
        >
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword(!showPassword)}
          >
            {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </Field>
        <Field
          id="otp"
          label="Authenticator or recovery code"
          hint="Leave blank if you haven’t set up an authenticator."
          type="password"
          autoComplete="one-time-code"
          value={otp}
          onChange={(event) => setOtp(event.target.value)}
        />
        {error && <Notice error>{error}</Notice>}
        <Button type="submit" busy={submitting}>
          {submitting ? (
            "Signing in…"
          ) : (
            <>
              Sign in <ArrowRight size={20} />
            </>
          )}
        </Button>
        <div className="ng-support">
          <HelpDialog title="Need help?">
            <p>
              Ask the school office for your username or a password reset. If
              you lost your authenticator, enter your single-use recovery code
              or arrange private replacement with the school.
            </p>
            <p>Keep passwords and codes private.</p>
          </HelpDialog>
          <Link to="/signup">Request access</Link>
        </div>
      </form>
    </main>
  );
}
