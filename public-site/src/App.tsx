import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { PublicSiteLayout } from "./layouts/PublicSiteLayout";
import { RouteTransition } from "./components/RouteTransition";
import { HomePage } from "./pages/HomePage";
import { routePages } from "./lib/routePages";

const AboutPage = routePages.about.Page;
const WorksPage = routePages.works.Page;
const WorkDetailPage = routePages.workDetail.Page;
const CommissionPage = routePages.commission.Page;
const SupportPage = routePages.support.Page;
const ContactPage = routePages.contact.Page;
const NotFoundPage = routePages.notFound.Page;
const LegacyAdminRedirectPage = routePages.legacyAdmin.Page;

function PreviewRouter(): JSX.Element {
  const { page } = useParams();

  if (page === "about") return <AboutPage />;
  if (page === "works") return <WorksPage />;
  if (page === "commission") return <CommissionPage />;
  if (page === "support") return <SupportPage />;
  if (page === "contact") return <ContactPage />;

  return <HomePage />;
}

export function App(): JSX.Element {
  const location = useLocation();
  const embedded = location.pathname.startsWith("/preview/");

  return (
    <PublicSiteLayout embedded={embedded}>
      <RouteTransition embedded={embedded}>
        {(displayLocation) => (
          <Routes location={displayLocation}>
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/works" element={<WorksPage />} />
            <Route path="/works/:workId" element={<WorkDetailPage />} />
            <Route path="/commission" element={<CommissionPage />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/preview/:page" element={<PreviewRouter />} />
            <Route path="/admin" element={<LegacyAdminRedirectPage />} />
            <Route path="/admin/login" element={<Navigate to="/admin" replace />} />
            <Route path="/dashboard" element={<Navigate to="/admin" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        )}
      </RouteTransition>
    </PublicSiteLayout>
  );
}
