import { useEffect } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ArrowLeft, Home } from "lucide-react";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AppLayout } from "./layouts/AppLayout";
import { Admissions } from "./features/admissions/Admissions";
import { LoginPage } from "./features/auth/LoginPage";
import { AccessPage } from "./features/auth/AccessPage";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { StudentRecordsPage } from "./features/dashboard/StudentRecordsPage";
import { ScannerPage } from "./features/attendance/ScannerPage";
import { AttendanceReviewPage } from "./features/attendance/AttendanceReviewPage";
import { SchedulingPage } from "./features/scheduling/SchedulingPage";
import { AcademicsPage } from "./features/academics/AcademicsPage";
import { FeeManagement } from "./features/finance/FeeManagement";
import { AnnouncementsPage } from "./features/announcements/AnnouncementsPage";
import { ParentPortalPage } from "./features/family/ParentPortalPage";
import { OperationsPage } from "./features/operations/OperationsPage";
import { PracticePage } from "./features/practice/PracticePage";
import { QuestionBankPage } from "./features/practice/QuestionBankPage";
import { useAuthStore } from "./store/auth";
import type { Role } from "./types";
import "@fontsource-variable/source-sans-3";
import "@fontsource-variable/source-serif-4";
import "./design/tokens.css";
import "./styles.css";
import "./visual-refresh.css";
import "./journal.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
});
const ACADEMIC_ROLES: Role[] = ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"];
const SCANNER_ROLES: Role[] = ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"];
const FINANCE_ROLES: Role[] = [
  "SUPER_ADMIN",
  "PRINCIPAL",
  "ACCOUNTANT",
  "STUDENT",
  "PARENT",
];
const COMMUNITY_ROLES: Role[] = [
  "SUPER_ADMIN",
  "PRINCIPAL",
  "TEACHER",
  "ACCOUNTANT",
  "HR",
  "STUDENT",
  "PARENT",
];
const OPERATIONS_ROLES: Role[] = ["SUPER_ADMIN", "PRINCIPAL", "HR"];

function NotFoundPage() {
  const user = useAuthStore((state) => state.user);
  const home = user ? "/dashboard" : "/login";
  return (
    <main className="ng-desk ng-lost">
      <img alt="" src="/book.svg" width="56" height="56" />
      <h1>Page not found</h1>
      <p>
        This address may be out of date. Return to Nagari to find your page.
      </p>
      <Link className="ng-action" to={home}>
        <Home size={18} /> Back to {user ? "overview" : "sign in"}
      </Link>
      <button onClick={() => window.history.back()}>
        <ArrowLeft size={16} /> Previous page
      </button>
    </main>
  );
}

function useSessionExpiryHandler() {
  const logout = useAuthStore((state) => state.logout);
  useEffect(() => {
    const handleUnauthorized = () => logout();
    window.addEventListener("school:unauthorized", handleUnauthorized);
    return () =>
      window.removeEventListener("school:unauthorized", handleUnauthorized);
  }, [logout]);
}

export function App() {
  useSessionExpiryHandler();
  useEffect(
    () =>
      useAuthStore.subscribe((state, previous) => {
        if (state.user !== previous.user) queryClient.clear();
      }),
    [],
  );
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<AccessPage />} />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route
                element={
                  <ProtectedRoute allowedRoles={["SUPER_ADMIN", "PRINCIPAL"]} />
                }
              >
                <Route path="/admissions" element={<Admissions />} />
              </Route>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route element={<ProtectedRoute allowedRoles={["STUDENT"]} />}>
                <Route path="/my-records" element={<StudentRecordsPage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={SCANNER_ROLES} />}>
                <Route path="/attendance/scanner" element={<ScannerPage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={SCANNER_ROLES} />}>
                <Route
                  path="/attendance/review"
                  element={<AttendanceReviewPage />}
                />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={ACADEMIC_ROLES} />}>
                <Route path="/academics" element={<AcademicsPage />} />
              </Route>
              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={[...ACADEMIC_ROLES, "STUDENT", "PARENT"]}
                  />
                }
              >
                <Route path="/scheduling" element={<SchedulingPage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={FINANCE_ROLES} />}>
                <Route path="/finance" element={<FeeManagement />} />
              </Route>
              <Route
                element={<ProtectedRoute allowedRoles={COMMUNITY_ROLES} />}
              >
                <Route path="/announcements" element={<AnnouncementsPage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={["PARENT"]} />}>
                <Route path="/parent-portal" element={<ParentPortalPage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={["STUDENT"]} />}>
                <Route path="/practice" element={<PracticePage />} />
              </Route>
              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={["SUPER_ADMIN", "PRINCIPAL", "TEACHER"]}
                  />
                }
              >
                <Route
                  path="/practice/question-bank"
                  element={<QuestionBankPage />}
                />
              </Route>
              <Route
                element={<ProtectedRoute allowedRoles={OPERATIONS_ROLES} />}
              >
                <Route path="/operations" element={<OperationsPage />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
