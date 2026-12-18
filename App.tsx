import { ThemeProvider } from './context/ThemeContext.tsx';
import { RouterProvider, useRouter } from './context/RouterContext.tsx';
import { AuthProvider } from './context/AuthContext.tsx';
import { Layout } from './components/Layout.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { FindJobsPage } from './pages/FindJobsPage.tsx';
import { JobDetailsPage } from './pages/JobDetailsPage.tsx';
import { CompaniesPage, CompanyDetailsPage } from './pages/CompaniesPages.tsx';
import {
  AboutUsPage,
  CareerAdvicePage,
  ContactUsPage,
  PrivacyPolicyPage,
  TermsPage,
} from './pages/StaticPages.tsx';
import {
  CandidateRegisterPage,
  ForgotPasswordPage,
  LoginPage,
  RecruiterRegisterPage,
} from './pages/AuthPages.tsx';
import {
  CandidateDashboardPage,
  CandidateProfilePage,
  MyApplicationsPage,
  SavedJobsPage,
} from './pages/CandidatePages.tsx';
import {
  ApplicantsPage,
  ManageJobsPage,
  PostJobPage,
  RecruiterDashboardPage,
} from './pages/RecruiterPages.tsx';
import {
  AdminCompaniesPage,
  AdminDashboardPage,
  AdminJobsPage,
  AdminUsersPage,
} from './pages/AdminPages.tsx';
import { NotificationsPage } from './pages/NotificationsPage.tsx';

function AppRoutes() {
  const { pathname, navigate } = useRouter();
  const path = pathname.replace(/\/+$/, '') || '/';

  if (path === '/') return <HomePage />;
  if (path === '/jobs') return <FindJobsPage />;
  if (path.startsWith('/jobs/')) return <JobDetailsPage jobId={path.slice('/jobs/'.length)} />;
  if (path === '/companies') return <CompaniesPage />;
  if (path.startsWith('/companies/')) return <CompanyDetailsPage slug={path.slice('/companies/'.length)} />;
  if (path === '/about') return <AboutUsPage />;
  if (path === '/career-advice') return <CareerAdvicePage />;
  if (path === '/contact') return <ContactUsPage />;
  if (path === '/privacy') return <PrivacyPolicyPage />;
  if (path === '/terms') return <TermsPage />;
  if (path === '/login') return <LoginPage />;
  if (path === '/register/candidate') return <CandidateRegisterPage />;
  if (path === '/register/recruiter') return <RecruiterRegisterPage />;
  if (path === '/forgot-password') return <ForgotPasswordPage />;
  if (path === '/candidate/dashboard') return <CandidateDashboardPage />;
  if (path === '/candidate/profile') return <CandidateProfilePage />;
  if (path === '/candidate/applications') return <MyApplicationsPage />;
  if (path === '/candidate/saved') return <SavedJobsPage />;
  if (path === '/recruiter/dashboard') return <RecruiterDashboardPage />;
  if (path === '/recruiter/post-job') return <PostJobPage />;
  if (path === '/recruiter/manage-jobs') return <ManageJobsPage />;
  if (path === '/recruiter/applicants') return <ApplicantsPage />;
  if (path === '/admin/dashboard') return <AdminDashboardPage />;
  if (path === '/admin/users') return <AdminUsersPage />;
  if (path === '/admin/companies') return <AdminCompaniesPage />;
  if (path === '/admin/jobs') return <AdminJobsPage />;
  if (path === '/notifications') return <NotificationsPage />;

  return (
    <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
      <h1 className="font-display text-3xl font-bold text-[#102A56] dark:text-white">
        Page Not Found
      </h1>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        The requested CareerHub route does not exist.
      </p>
      <button
        type="button"
        onClick={() => navigate('/')}
        className="px-5 py-2.5 rounded-lg bg-[#2563EB] text-white text-sm font-semibold"
      >
        Return Home
      </button>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <RouterProvider>
        <AuthProvider>
          <Layout>
            <AppRoutes />
          </Layout>
        </AuthProvider>
      </RouterProvider>
    </ThemeProvider>
  );
}
