import { useEffect, useRef, useState, type FormEvent } from "react";
import { AxiosError } from "axios";
import {
  CheckCircle2,
  Keyboard,
  ScanLine,
  ShieldCheck,
  UserRound,
  XCircle,
} from "lucide-react";
import { api } from "../../services/api";
import type { ApiError, AttendanceScanResult } from "../../types";

import { useAuthStore } from "../../store/auth";

type Arrival = {
  event_id: string;
  occurred: string;
  device_id: string;
  barcode_token: string;
};
const send = (event: Arrival) =>
  api.post<AttendanceScanResult>("/attendance/scan/", event);
function queue(key: string): Arrival[] {
  const records: Arrival[] = JSON.parse(sessionStorage.getItem(key) || "[]");
  const live = records.filter(
    (item) => Date.now() - Date.parse(item.occurred) < 43200000,
  );
  sessionStorage.setItem(key, JSON.stringify(live));
  return live;
}

function Handover({ record }: { record: number }) {
  const [collector, setCollector] = useState("");
  const [proof, verify] = useState<{ collector: string; proof: string }>();
  const [message, report] = useState("");
  const [busy, wait] = useState(false);
  const [online, network] = useState(navigator.onLine);
  useEffect(() => {
    const change = () => {
      network(navigator.onLine);
      verify(undefined);
      report("Check the collector again after reconnecting.");
    };
    window.addEventListener("offline", change);
    window.addEventListener("online", change);
    return () => {
      window.removeEventListener("offline", change);
      window.removeEventListener("online", change);
    };
  }, []);
  const [done, complete] = useState(false);
  useEffect(() => {
    if (!proof) return;
    const timer = setTimeout(() => {
      verify(undefined);
      report("Verification expired. Check the collector again.");
    }, 60000);
    return () => clearTimeout(timer);
  }, [proof]);
  async function check(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    if (!navigator.onLine) {
      verify(undefined);
      report("Offline. Hold the learner and verify again online.");
      return;
    }
    wait(true);
    report("");
    try {
      const response = await api.post(
        "/attendance/release/",
        proof
          ? {
              record,
              collector,
              proof: proof.proof,
              checked: values.has("checked"),
              reason: values.get("reason"),
            }
          : { record, collector, action: "verify" },
      );
      if (proof) {
        complete(true);
        verify(undefined);
        report("Departure recorded.");
      } else verify(response.data);
    } catch (error) {
      verify(undefined);
      report(
        "Hold the learner. " +
          ((error as AxiosError<ApiError>).response?.data.error ||
            "Check with the safeguarding lead before retrying."),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className="surface-card handover">
      <h3>Authorised collection</h3>
      {!done && (
        <form onSubmit={check}>
          <label>
            Registered collector ID
            <input
              className="text-input"
              disabled={busy}
              inputMode="numeric"
              required
              pattern="[0-9]+"
              value={collector}
              onChange={(e) => {
                setCollector(e.target.value);
                verify(undefined);
                report("");
              }}
            />
          </label>
          {proof && (
            <>
              <p>Registered collector , {proof.collector}</p>
              <label>
                <input type="checkbox" name="checked" required /> I checked this
                person’s identity against the school register.
              </label>
              <label>
                Departure reason
                <input
                  className="text-input"
                  required
                  name="reason"
                  maxLength={200}
                />
              </label>
            </>
          )}
          <button className="button button-primary" disabled={busy || !online}>
            {proof ? "Approve departure" : "Verify collector"}
          </button>
        </form>
      )}
      <p role="status">{message}</p>
    </section>
  );
}

export function ScannerPage() {
  const [token, setToken] = useState("");
  const [result, setResult] = useState<AttendanceScanResult | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const role = useAuthStore((state) => state.user?.role);
  const [notice, inform] = useState("");
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 120000);
    return () => clearTimeout(timer);
  }, [result]);
  const operator = useAuthStore((state) => state.user?.username);
  const key = "arrivals:" + operator;
  const [pending, setPending] = useState(() => queue(key).length);
  const sync = async () => {
    setSubmitting(true);
    setResult(null);
    inform("");
    setError("");
    try {
      for (const item of queue(key)) {
        try {
          await send(item);
          sessionStorage.setItem(
            key,
            JSON.stringify(
              queue(key).filter((row) => row.event_id !== item.event_id),
            ),
          );
        } catch (error) {
          const why = (error as AxiosError<ApiError>).response?.data?.error;
          setError(
            why
              ? "Review arrival " + item.occurred + " , " + why
              : "Reconnect and retry before closing this tab.",
          );
        }
      }
      if (!queue(key).length) inform("All queued arrivals synced.");
    } finally {
      setPending(queue(key).length);
      setSubmitting(false);
    }
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const canAutoFocus = () => window.matchMedia("(pointer: fine)").matches;
  useEffect(() => {
    if (!submitting && canAutoFocus()) inputRef.current?.focus();
  }, [submitting]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    inform("");
    setError("");
    setResult(null);
    setSubmitting(true);
    const device = sessionStorage.getItem("station") || crypto.randomUUID();
    sessionStorage.setItem("station", device);
    const item = {
      event_id: crypto.randomUUID(),
      device_id: device,
      barcode_token: token.trim(),
      occurred: new Date().toISOString(),
    };
    try {
      const response = await send(item);
      setResult(response.data);
      setToken("");
    } catch (err) {
      const response = (err as AxiosError<ApiError>).response;
      if (response) setError(response.data?.error ?? "Review this scan.");
      else if (import.meta.env.VITE_OFFLINE_ARRIVALS !== "1")
        setError("Connect to the network to record this arrival.");
      else {
        const items = [...queue(key), item];
        sessionStorage.setItem(key, JSON.stringify(items));
        setPending(items.length);
        setToken("");
      }
    } finally {
      setToken("");
      setSubmitting(false);
    }
  };
  return (
    <section className="feature-page ng-desk ng-gate">
      <div className="page-intro">
        <h2>Barcode scanner</h2>
        <p>
          Scan a school ID or type its code to verify a student or staff member.
        </p>
      </div>
      {notice && <p role="status">{notice}</p>}
      {pending > 0 && (
        <p role="status">
          {pending} unsynced arrivals. Not confirmed. Retry within 12 hours
          before closing this tab.{" "}
          <button type="button" disabled={submitting} onClick={sync}>
            Retry arrivals
          </button>
        </p>
      )}
      <div className="scanner-grid">
        <div className="surface-card scanner-card">
          <form onSubmit={submit} className="scan-form">
            <label htmlFor="barcode-token">
              Barcode token
              <input
                type="password"
                id="barcode-token"
                ref={inputRef}
                value={token}
                disabled={submitting}
                onChange={(event) => {
                  inform("");
                  setError("");
                  setResult(null);
                  setToken(event.target.value);
                }}
                placeholder="SCH-…"
                autoComplete="off"
                spellCheck={false}
                required
              />
            </label>
            <button
              className="button button-primary"
              type="submit"
              disabled={submitting || !token.trim()}
            >
              {submitting ? (
                <>
                  <span className="spinner" /> Checking…
                </>
              ) : (
                <>
                  <ScanLine size={17} /> Verify scan
                </>
              )}
            </button>
          </form>
          {error && (
            <div className="notice-card notice-error" role="alert">
              <XCircle size={17} />
              {error}
            </div>
          )}
          <div className="scanner-help">
            <Keyboard size={16} />
            <span>
              USB scanners act like keyboards. On a computer, the code field
              refocuses after each scan.
            </span>
          </div>
        </div>
        <div
          role="status"
          aria-live="polite"
          className={
            result
              ? "verification-card surface-card verified"
              : "verification-card surface-card"
          }
        >
          {result ? (
            <>
              <div className="verification-icon">
                <CheckCircle2 size={28} />
              </div>
              <strong>
                {result.duplicate ? "Already recorded" : "Arrival confirmed"}
              </strong>
              <h3>{result.name}</h3>
              <p>
                {result.class ?? result.department ?? "Nagari school community"}
              </p>
              <div className="result-status">
                <strong>
                  {result.status === "PRESENT"
                    ? "Present"
                    : result.status === "LATE"
                      ? "Arrived late"
                      : result.status}
                </strong>
                <span>
                  {result.duplicate
                    ? "This arrival was already recorded today."
                    : "Attendance has been recorded."}
                </span>
              </div>
              <div className="anti-fraud">
                <ShieldCheck size={16} />
                <span>Confirm the photo on the ID card at the gate.</span>
              </div>
            </>
          ) : (
            <>
              <UserRound size={40} />
              <h3>Awaiting scan</h3>
              <p>
                The verified profile and attendance result will appear here.
              </p>
            </>
          )}
        </div>
      </div>
      {result && (
        <button
          className="button button-secondary"
          onClick={() => {
            setResult(null);
            inputRef.current?.focus();
          }}
        >
          Clear identity
        </button>
      )}
      {result?.type === "student" &&
        (role === "SUPER_ADMIN" || role === "PRINCIPAL") && (
          <Handover key={result.record_id} record={result.record_id} />
        )}
    </section>
  );
}
