import { Navigate, Route, Routes } from "react-router-dom";
import { PageErrorBoundary } from "@shared/components/shared/PageErrorBoundary";

import { AdminDashboardPage } from "./pages/admin/AdminDashboardPage";

export function App(): JSX.Element {
  return <PageErrorBoundary>
    <Routes>
      <Route path="/dashboard" element={<AdminDashboardPage />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  </PageErrorBoundary>;
}
