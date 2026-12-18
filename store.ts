import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { hashPassword } from './security.ts';
import type {
  User,
  CandidateProfile,
  Company,
  RecruiterProfile,
  JobCategory,
  Job,
  ResumeItem,
  JobApplication,
  SavedJob,
  SavedSearch,
  EducationItem,
  WorkExperienceItem,
  SkillItem,
  CertificationItem,
  InterviewItem,
  NotificationItem,
  ContactMessage,
} from '../src/types/careerhub.ts';

export interface StoredUser extends User {
  passwordHash: string;
}

export interface StoredResume extends ResumeItem {
  filePath: string;
}

export interface CareerHubDatabase {
  users: StoredUser[];
  candidateProfiles: CandidateProfile[];
  companies: Company[];
  recruiterProfiles: RecruiterProfile[];
  categories: JobCategory[];
  jobs: Job[];
  resumes: StoredResume[];
  applications: JobApplication[];
  savedJobs: SavedJob[];
  savedSearches: SavedSearch[];
  education: EducationItem[];
  workExperience: WorkExperienceItem[];
  skills: SkillItem[];
  certifications: CertificationItem[];
  interviews: InterviewItem[];
  notifications: NotificationItem[];
  contactMessages: ContactMessage[];
  newsletterSubscribers: { id: string; email: string; createdAt: string }[];
  adminClaimed: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'careerhub-db.json');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

// Optional Supabase client when configured in environment variables
let supabaseClient: SupabaseClient | null = null;
export function getSupabaseClient(): SupabaseClient | null {
  if (supabaseClient) return supabaseClient;
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (url && key) {
    supabaseClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return supabaseClient;
  }
  return null;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString();
}

function daysAhead(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

function createSeedData(): CareerHubDatabase {
  const now = new Date().toISOString();

  // Sample non-admin demo accounts for preview convenience (admin must be claimed or configured via ADMIN_PASSCODE)
  const demoCandidateId = 'usr-cand-demo-1';
  const demoCandidateProfileId = 'cand-prof-1';

  const demoRecruiter1Id = 'usr-rec-demo-1';
  const demoRecruiterProf1Id = 'rec-prof-1';
  const demoRecruiter2Id = 'usr-rec-demo-2';
  const demoRecruiterProf2Id = 'rec-prof-2';

  const categories: JobCategory[] = [
    { id: 'cat-1', name: 'Software Development', slug: 'software-development', description: 'Backend, distributed systems, mobile, and platform engineering roles.' },
    { id: 'cat-2', name: 'Web Development', slug: 'web-development', description: 'Frontend, full-stack web architecture, and UI engineering.' },
    { id: 'cat-3', name: 'Data Science', slug: 'data-science', description: 'Analytics, statistical modeling, data pipelines, and business intelligence.' },
    { id: 'cat-4', name: 'Artificial Intelligence', slug: 'artificial-intelligence', description: 'Machine learning engineering, LLM systems, and applied research.' },
    { id: 'cat-5', name: 'Cybersecurity', slug: 'cybersecurity', description: 'Application security, cloud defense, SOC operations, and compliance.' },
    { id: 'cat-6', name: 'Marketing', slug: 'marketing', description: 'Product marketing, growth strategy, demand generation, and brand communications.' },
    { id: 'cat-7', name: 'Finance', slug: 'finance', description: 'Corporate finance, FP&A, accounting, and risk analysis.' },
    { id: 'cat-8', name: 'Human Resources', slug: 'human-resources', description: 'Talent acquisition, people operations, and organizational development.' },
    { id: 'cat-9', name: 'Business Management', slug: 'business-management', description: 'Product strategy, operations leadership, and program management.' },
    { id: 'cat-10', name: 'Graphic Design', slug: 'graphic-design', description: 'Brand identity, visual design systems, motion, and digital product design.' },
  ];

  const companies: Company[] = [
    {
      id: 'comp-1',
      name: 'Vanguard Cloud Systems',
      slug: 'vanguard-cloud-systems',
      logoUrl: null,
      industry: 'Enterprise Cloud Infrastructure',
      size: '500–1,000 employees',
      headquarters: 'San Francisco, CA',
      websiteUrl: 'https://example.com/vanguard',
      foundedYear: 2018,
      description: 'Vanguard Cloud Systems builds resilient multi-region orchestration engines and developer observability platforms trusted by engineering teams worldwide.',
      isVerified: true,
      createdAt: daysAgo(90),
      updatedAt: now,
    },
    {
      id: 'comp-2',
      name: 'Aegis Security Labs',
      slug: 'aegis-security-labs',
      logoUrl: null,
      industry: 'Cybersecurity & Zero Trust',
      size: '200–500 employees',
      headquarters: 'Austin, TX',
      websiteUrl: 'https://example.com/aegis',
      foundedYear: 2020,
      description: 'Aegis Security Labs delivers automated vulnerability detection, continuous compliance posture management, and identity-first network security.',
      isVerified: true,
      createdAt: daysAgo(80),
      updatedAt: now,
    },
    {
      id: 'comp-3',
      name: 'Meridian FinTech',
      slug: 'meridian-fintech',
      logoUrl: null,
      industry: 'Financial Technology',
      size: '1,000–5,000 employees',
      headquarters: 'New York, NY',
      websiteUrl: 'https://example.com/meridian',
      foundedYear: 2016,
      description: 'Meridian FinTech powers real-time treasury management, cross-border settlements, and automated risk analytics for modern enterprises.',
      isVerified: true,
      createdAt: daysAgo(75),
      updatedAt: now,
    },
    {
      id: 'comp-4',
      name: 'Helios Neural Studio',
      slug: 'helios-neural-studio',
      logoUrl: null,
      industry: 'Applied Artificial Intelligence',
      size: '50–200 employees',
      headquarters: 'Seattle, WA',
      websiteUrl: 'https://example.com/helios',
      foundedYear: 2022,
      description: 'Helios Neural Studio develops domain-tuned multimodal inference pipelines and enterprise workflow intelligence systems.',
      isVerified: true,
      createdAt: daysAgo(60),
      updatedAt: now,
    },
    {
      id: 'comp-5',
      name: 'Northstar Digital Commerce',
      slug: 'northstar-digital-commerce',
      logoUrl: null,
      industry: 'Retail Technology & SaaS',
      size: '200–500 employees',
      headquarters: 'Bengaluru, India',
      websiteUrl: 'https://example.com/northstar',
      foundedYear: 2019,
      description: 'Northstar Digital Commerce builds composable storefront infrastructure, inventory telemetry, and global checkout experiences.',
      isVerified: true,
      createdAt: daysAgo(50),
      updatedAt: now,
    },
    {
      id: 'comp-6',
      name: 'Atelier Forma',
      slug: 'atelier-forma',
      logoUrl: null,
      industry: 'Brand & Product Design',
      size: '50–200 employees',
      headquarters: 'London, UK',
      websiteUrl: 'https://example.com/atelier',
      foundedYear: 2021,
      description: 'Atelier Forma partners with high-growth technology ventures to craft design systems, editorial identities, and flagship digital products.',
      isVerified: false,
      createdAt: daysAgo(30),
      updatedAt: now,
    },
  ];

  // Note: Demo non-admin accounts use a deterministic password hash for the interactive Demo Login button
  const demoPass = hashPassword('CareerHubDemo#2026');

  const users: StoredUser[] = [
    {
      id: demoCandidateId,
      email: 'arjun.mehta@careerhub.demo',
      passwordHash: demoPass,
      fullName: 'Arjun Mehta',
      role: 'CANDIDATE',
      avatarUrl: null,
      isActive: true,
      createdAt: daysAgo(45),
      updatedAt: now,
    },
    {
      id: demoRecruiter1Id,
      email: 'elena.vance@vanguard.demo',
      passwordHash: demoPass,
      fullName: 'Elena Vance',
      role: 'RECRUITER',
      avatarUrl: null,
      isActive: true,
      createdAt: daysAgo(60),
      updatedAt: now,
    },
    {
      id: demoRecruiter2Id,
      email: 'rohan.kapoor@northstar.demo',
      passwordHash: demoPass,
      fullName: 'Rohan Kapoor',
      role: 'RECRUITER',
      avatarUrl: null,
      isActive: true,
      createdAt: daysAgo(40),
      updatedAt: now,
    },
  ];

  const candidateProfiles: CandidateProfile[] = [
    {
      id: demoCandidateProfileId,
      userId: demoCandidateId,
      headline: 'Full-Stack Software Engineer · TypeScript, React, Node.js & PostgreSQL',
      bio: 'Product-focused software engineer with 4 years of experience architecting scalable SaaS web platforms, RESTful APIs, and accessible design systems.',
      phone: '+1 (415) 555-0184',
      location: 'San Francisco, CA',
      experienceYears: 4,
      desiredRole: 'Senior Full-Stack Engineer',
      expectedSalary: 145000,
      linkedinUrl: 'https://linkedin.com/in/arjun-mehta-dev',
      githubUrl: 'https://github.com/arjun-mehta-dev',
      portfolioUrl: 'https://arjunmehta.dev',
      availability: '2 Weeks Notice',
      updatedAt: now,
    },
  ];

  const recruiterProfiles: RecruiterProfile[] = [
    {
      id: demoRecruiterProf1Id,
      userId: demoRecruiter1Id,
      companyId: 'comp-1',
      jobTitle: 'Head of Technical Recruiting',
      phone: '+1 (415) 555-0120',
    },
    {
      id: demoRecruiterProf2Id,
      userId: demoRecruiter2Id,
      companyId: 'comp-5',
      jobTitle: 'Engineering Talent Partner',
      phone: '+91 80 5550 1420',
    },
  ];

  // Create a sample PDF file on disk for the demo candidate resume so real downloads work out of the box
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const sampleResumeFilename = 'sample-arjun-mehta-resume.pdf';
  const sampleResumePath = path.join(UPLOADS_DIR, sampleResumeFilename);
  if (!fs.existsSync(sampleResumePath)) {
    const minimalPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 130 >> stream
BT /F1 18 Tf 50 720 Td (Arjun Mehta - Full-Stack Software Engineer) Tj 0 -30 Td /F1 12 Tf (Experience: TypeScript, React, Next.js, Node.js, PostgreSQL) Tj ET
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000422 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
490
%%EOF`;
    fs.writeFileSync(sampleResumePath, minimalPdf, 'utf8');
  }

  const resumes: StoredResume[] = [
    {
      id: 'res-demo-1',
      candidateId: demoCandidateProfileId,
      title: 'Arjun Mehta — Full-Stack Engineer Resume (2026)',
      fileName: 'Arjun_Mehta_Resume_2026.pdf',
      filePath: sampleResumeFilename,
      mimeType: 'application/pdf',
      fileSizeBytes: fs.statSync(sampleResumePath).size,
      isPrimary: true,
      createdAt: daysAgo(12),
    },
  ];

  const education: EducationItem[] = [
    {
      id: 'edu-1',
      candidateId: demoCandidateProfileId,
      institution: 'University of California, Berkeley',
      degree: 'B.S.',
      fieldOfStudy: 'Electrical Engineering & Computer Sciences',
      startYear: 2018,
      endYear: 2022,
      grade: '3.84 GPA',
    },
  ];

  const workExperience: WorkExperienceItem[] = [
    {
      id: 'exp-1',
      candidateId: demoCandidateProfileId,
      companyName: 'CloudScale Analytics',
      jobTitle: 'Software Engineer II',
      location: 'San Francisco, CA',
      startDate: '2023-06',
      endDate: null,
      isCurrent: true,
      description: 'Led development of multi-tenant analytics dashboards in React and TypeScript, reducing query latency by 42% across PostgreSQL reporting endpoints.',
    },
    {
      id: 'exp-2',
      candidateId: demoCandidateProfileId,
      companyName: 'BrightPath Systems',
      jobTitle: 'Junior Full-Stack Developer',
      location: 'San Jose, CA',
      startDate: '2022-07',
      endDate: '2023-05',
      isCurrent: false,
      description: 'Built internal recruitment workflow microservices and automated document ingestion pipelines.',
    },
  ];

  const skills: SkillItem[] = [
    { id: 'sk-1', candidateId: demoCandidateProfileId, name: 'TypeScript', proficiency: 'Expert' },
    { id: 'sk-2', candidateId: demoCandidateProfileId, name: 'React & Next.js', proficiency: 'Expert' },
    { id: 'sk-3', candidateId: demoCandidateProfileId, name: 'Node.js & Express', proficiency: 'Advanced' },
    { id: 'sk-4', candidateId: demoCandidateProfileId, name: 'PostgreSQL', proficiency: 'Advanced' },
    { id: 'sk-5', candidateId: demoCandidateProfileId, name: 'Tailwind CSS', proficiency: 'Expert' },
  ];

  const certifications: CertificationItem[] = [
    {
      id: 'cert-1',
      candidateId: demoCandidateProfileId,
      name: 'AWS Certified Solutions Architect — Associate',
      issuingOrganization: 'Amazon Web Services',
      issueDate: '2025-03',
      credentialUrl: 'https://aws.amazon.com/certification/',
    },
  ];

  const jobs: Job[] = [
    {
      id: 'job-1',
      title: 'Senior Full-Stack Engineer (Platform)',
      companyId: 'comp-1',
      recruiterId: demoRecruiterProf1Id,
      categoryId: 'cat-1',
      location: 'San Francisco, CA',
      workMode: 'Hybrid',
      employmentType: 'Full-Time',
      experienceLevel: 'Senior',
      minExperienceYears: 4,
      salaryMin: 155000,
      salaryMax: 195000,
      currency: 'USD',
      description: 'Join Vanguard Cloud Systems to design and scale our core developer observability control plane. You will own end-to-end architecture across TypeScript React interfaces and high-throughput Node.js & PostgreSQL services.',
      responsibilities: [
        'Architect and ship customer-facing telemetry workflows in React, TypeScript, and Tailwind CSS.',
        'Design normalized relational database schemas and low-latency REST APIs.',
        'Partner with infrastructure and product design leads to elevate system reliability.',
        'Mentor mid-level engineers through structured code reviews and architecture RFCs.',
      ],
      qualifications: [
        '4+ years of production full-stack engineering experience with TypeScript and React.',
        'Strong command of PostgreSQL query optimization and transactional integrity.',
        'Experience designing secure role-based access control and authentication flows.',
      ],
      skillsRequired: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker'],
      applicationDeadline: daysAhead(35),
      isActive: true,
      isFeatured: true,
      isReported: false,
      viewsCount: 412,
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
    {
      id: 'job-2',
      title: 'Frontend Web Architect',
      companyId: 'comp-5',
      recruiterId: demoRecruiterProf2Id,
      categoryId: 'cat-2',
      location: 'Bengaluru, India',
      workMode: 'Hybrid',
      employmentType: 'Full-Time',
      experienceLevel: 'Senior',
      minExperienceYears: 4,
      salaryMin: 95000,
      salaryMax: 130000,
      currency: 'USD',
      description: 'Northstar Digital Commerce is seeking a Frontend Web Architect to lead our next-generation composable storefront engine used by hundreds of global merchants.',
      responsibilities: [
        'Establish frontend performance budgets, Core Web Vitals monitoring, and accessibility standards.',
        'Build reusable, themeable UI component primitives in React and TypeScript.',
        'Collaborate with checkout API teams to streamline sub-second storefront transitions.',
      ],
      qualifications: [
        '4+ years building complex single-page or SSR web applications.',
        'Deep familiarity with modern CSS architecture, state management, and bundle optimization.',
      ],
      skillsRequired: ['React', 'Next.js', 'TypeScript', 'Tailwind CSS', 'Web Performance'],
      applicationDeadline: daysAhead(28),
      isActive: true,
      isFeatured: true,
      isReported: false,
      viewsCount: 289,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
    },
    {
      id: 'job-3',
      title: 'Applied AI & LLM Systems Engineer',
      companyId: 'comp-4',
      recruiterId: demoRecruiterProf1Id,
      categoryId: 'cat-4',
      location: 'Seattle, WA',
      workMode: 'Remote',
      employmentType: 'Full-Time',
      experienceLevel: 'Mid Level',
      minExperienceYears: 3,
      salaryMin: 160000,
      salaryMax: 210000,
      currency: 'USD',
      description: 'Build production-grade retrieval-augmented generation workflows, structured extraction pipelines, and automated evaluation suites for enterprise customers.',
      responsibilities: [
        'Develop low-latency inference orchestration services with strict schema validation.',
        'Design benchmark datasets and automated regression scoring for model updates.',
        'Integrate vector indexing and hybrid search across PostgreSQL and cloud pipelines.',
      ],
      qualifications: [
        '3+ years building backend systems in Python or TypeScript.',
        'Hands-on experience with LLM evaluation, embeddings, and prompt reliability.',
      ],
      skillsRequired: ['Python', 'TypeScript', 'Machine Learning', 'PostgreSQL', 'RAG'],
      applicationDeadline: daysAhead(40),
      isActive: true,
      isFeatured: true,
      isReported: false,
      viewsCount: 530,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      id: 'job-4',
      title: 'Cloud Application Security Engineer',
      companyId: 'comp-2',
      recruiterId: demoRecruiterProf1Id,
      categoryId: 'cat-5',
      location: 'Austin, TX',
      workMode: 'Hybrid',
      employmentType: 'Full-Time',
      experienceLevel: 'Mid Level',
      minExperienceYears: 3,
      salaryMin: 140000,
      salaryMax: 175000,
      currency: 'USD',
      description: 'Protect enterprise cloud workloads by conducting threat modeling, automating SAST/DAST pipelines, and hardening multi-tenant API architectures.',
      responsibilities: [
        'Lead architectural security reviews and penetration testing remediation sprints.',
        'Implement automated dependency auditing and IAM least-privilege guardrails.',
        'Partner with product engineers to eliminate OWASP Top 10 risks early in SDLC.',
      ],
      qualifications: [
        '3+ years in application or cloud security engineering.',
        'Fluency in OAuth 2.0, JWT security, TLS, and container isolation.',
      ],
      skillsRequired: ['AppSec', 'Cloud Security', 'OAuth 2.0', 'Kubernetes', 'Threat Modeling'],
      applicationDeadline: daysAhead(25),
      isActive: true,
      isFeatured: true,
      isReported: false,
      viewsCount: 245,
      createdAt: daysAgo(4),
      updatedAt: daysAgo(4),
    },
    {
      id: 'job-5',
      title: 'Senior Data Scientist — Risk Modeling',
      companyId: 'comp-3',
      recruiterId: demoRecruiterProf1Id,
      categoryId: 'cat-3',
      location: 'New York, NY',
      workMode: 'On-site',
      employmentType: 'Full-Time',
      experienceLevel: 'Senior',
      minExperienceYears: 5,
      salaryMin: 165000,
      salaryMax: 205000,
      currency: 'USD',
      description: 'Design statistical fraud detection and liquidity forecasting models powering real-time institutional settlements at Meridian FinTech.',
      responsibilities: [
        'Develop and monitor real-time anomaly scoring models across high-volume payment streams.',
        'Collaborate with data engineering to deploy reproducible feature stores.',
        'Present model governance findings to executive risk committees.',
      ],
      qualifications: [
        'M.S. or equivalent quantitative experience in Statistics, CS, or Mathematics.',
        '5+ years deploying predictive models in production financial environments.',
      ],
      skillsRequired: ['Python', 'SQL', 'Statistical Modeling', 'PyTorch', 'Airflow'],
      applicationDeadline: daysAhead(30),
      isActive: true,
      isFeatured: false,
      isReported: false,
      viewsCount: 198,
      createdAt: daysAgo(5),
      updatedAt: daysAgo(5),
    },
    {
      id: 'job-6',
      title: 'Product Design Lead — Design Systems',
      companyId: 'comp-6',
      recruiterId: demoRecruiterProf2Id,
      categoryId: 'cat-10',
      location: 'London, UK',
      workMode: 'Remote',
      employmentType: 'Full-Time',
      experienceLevel: 'Lead / Principal',
      minExperienceYears: 6,
      salaryMin: 125000,
      salaryMax: 155000,
      currency: 'USD',
      description: 'Shape multi-brand design systems, typographic standards, and high-craft interactive product surfaces for Atelier Forma partner startups.',
      responsibilities: [
        'Own component token libraries across Figma and production React implementations.',
        'Establish WCAG AA accessibility audits and responsive layout guidelines.',
        'Mentor senior product designers across client engagements.',
      ],
      qualifications: [
        '6+ years of product and design systems leadership.',
        'Portfolio demonstrating complex SaaS dashboards and editorial web design.',
      ],
      skillsRequired: ['Design Systems', 'Figma', 'Typography', 'Accessibility', 'Prototyping'],
      applicationDeadline: daysAhead(22),
      isActive: true,
      isFeatured: false,
      isReported: false,
      viewsCount: 176,
      createdAt: daysAgo(6),
      updatedAt: daysAgo(6),
    },
    {
      id: 'job-7',
      title: 'Growth & Product Marketing Manager',
      companyId: 'comp-5',
      recruiterId: demoRecruiterProf2Id,
      categoryId: 'cat-6',
      location: 'Remote',
      workMode: 'Remote',
      employmentType: 'Full-Time',
      experienceLevel: 'Mid Level',
      minExperienceYears: 3,
      salaryMin: 105000,
      salaryMax: 135000,
      currency: 'USD',
      description: 'Drive global merchant adoption through sharp positioning, product launch campaigns, and conversion analytics at Northstar Digital Commerce.',
      responsibilities: [
        'Craft messaging frameworks, competitive battlecards, and customer case studies.',
        'Run multi-channel acquisition experiments and measure pipeline attribution.',
      ],
      qualifications: [
        '3+ years in B2B SaaS product or growth marketing.',
        'Strong analytical fluency with funnel metrics and lifecycle automation.',
      ],
      skillsRequired: ['Product Marketing', 'B2B SaaS', 'Demand Gen', 'Analytics', 'Copywriting'],
      applicationDeadline: daysAhead(20),
      isActive: true,
      isFeatured: false,
      isReported: false,
      viewsCount: 142,
      createdAt: daysAgo(7),
      updatedAt: daysAgo(7),
    },
    {
      id: 'job-8',
      title: 'Corporate FP&A Associate',
      companyId: 'comp-3',
      recruiterId: demoRecruiterProf1Id,
      categoryId: 'cat-7',
      location: 'New York, NY',
      workMode: 'Hybrid',
      employmentType: 'Full-Time',
      experienceLevel: 'Mid Level',
      minExperienceYears: 2,
      salaryMin: 115000,
      salaryMax: 145000,
      currency: 'USD',
      description: 'Support quarterly forecasting, unit-economics modeling, and strategic board reporting across Meridian FinTech business units.',
      responsibilities: [
        'Build dynamic three-statement financial models and SaaS cohort analyses.',
        'Partner with department leads on annual headcount and operating budgets.',
      ],
      qualifications: [
        '2+ years in FP&A, investment banking, or corporate finance.',
        'Advanced Excel, SQL, and financial reporting mastery.',
      ],
      skillsRequired: ['Financial Modeling', 'FP&A', 'SQL', 'Variance Analysis', 'Excel'],
      applicationDeadline: daysAhead(32),
      isActive: true,
      isFeatured: false,
      isReported: false,
      viewsCount: 118,
      createdAt: daysAgo(8),
      updatedAt: daysAgo(8),
    },
    {
      id: 'job-9',
      title: 'People Operations & Talent Specialist',
      companyId: 'comp-1',
      recruiterId: demoRecruiterProf1Id,
      categoryId: 'cat-8',
      location: 'San Francisco, CA',
      workMode: 'Hybrid',
      employmentType: 'Full-Time',
      experienceLevel: 'Entry Level',
      minExperienceYears: 1,
      salaryMin: 82000,
      salaryMax: 102000,
      currency: 'USD',
      description: 'Coordinate seamless candidate experiences, onboarding programs, and employee engagement initiatives across our growing engineering hubs.',
      responsibilities: [
        'Manage structured interview scheduling and candidate communications.',
        'Maintain HRIS accuracy and compliance documentation across US & global teams.',
      ],
      qualifications: [
        '1–3 years in recruiting coordination or people operations.',
        'Exceptional written communication and organizational rigor.',
      ],
      skillsRequired: ['Talent Operations', 'Onboarding', 'HRIS', 'Interview Coordination'],
      applicationDeadline: daysAhead(18),
      isActive: true,
      isFeatured: false,
      isReported: false,
      viewsCount: 95,
      createdAt: daysAgo(9),
      updatedAt: daysAgo(9),
    },
    {
      id: 'job-10',
      title: 'Technical Program Manager — Cloud Ops',
      companyId: 'comp-1',
      recruiterId: demoRecruiterProf1Id,
      categoryId: 'cat-9',
      location: 'Remote',
      workMode: 'Remote',
      employmentType: 'Full-Time',
      experienceLevel: 'Senior',
      minExperienceYears: 5,
      salaryMin: 150000,
      salaryMax: 185000,
      currency: 'USD',
      description: 'Orchestrate cross-functional cloud region rollouts, reliability initiatives, and enterprise customer migrations across engineering squads.',
      responsibilities: [
        'Drive quarterly roadmap alignment across platform, security, and support teams.',
        'Identify delivery bottlenecks and establish clear milestone reporting.',
      ],
      qualifications: [
        '5+ years as a Technical Program Manager in cloud SaaS.',
        'Proven track record shipping multi-quarter infrastructure programs.',
      ],
      skillsRequired: ['Program Management', 'Cloud Infrastructure', 'Agile', 'Risk Mitigation'],
      applicationDeadline: daysAhead(29),
      isActive: true,
      isFeatured: false,
      isReported: false,
      viewsCount: 164,
      createdAt: daysAgo(10),
      updatedAt: daysAgo(10),
    },
    {
      id: 'job-11',
      title: 'Full-Stack Web Developer Intern (Summer 2026)',
      companyId: 'comp-5',
      recruiterId: demoRecruiterProf2Id,
      categoryId: 'cat-2',
      location: 'Bengaluru, India',
      workMode: 'On-site',
      employmentType: 'Internship',
      experienceLevel: 'Entry Level',
      minExperienceYears: 0,
      salaryMin: 28000,
      salaryMax: 36000,
      currency: 'USD',
      description: 'A structured 16-week engineering internship working alongside senior architects on production merchant analytics and storefront widgets.',
      responsibilities: [
        'Implement responsive React components with automated unit and integration tests.',
        'Contribute to Node.js backend endpoints and database migrations.',
      ],
      qualifications: [
        'Pursuing or recently completed B.S./B.Tech in Computer Science or related field.',
        'Familiarity with JavaScript/TypeScript, React, and Git workflows.',
      ],
      skillsRequired: ['TypeScript', 'React', 'Node.js', 'Git'],
      applicationDeadline: daysAhead(45),
      isActive: true,
      isFeatured: false,
      isReported: false,
      viewsCount: 310,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      id: 'job-12',
      title: 'Contract Security Compliance Auditor',
      companyId: 'comp-2',
      recruiterId: demoRecruiterProf1Id,
      categoryId: 'cat-5',
      location: 'Remote',
      workMode: 'Remote',
      employmentType: 'Contract',
      experienceLevel: 'Senior',
      minExperienceYears: 4,
      salaryMin: 130000,
      salaryMax: 160000,
      currency: 'USD',
      description: 'Lead SOC 2 Type II and ISO 27001 readiness engagements for enterprise customers adopting Aegis Security Labs.',
      responsibilities: [
        'Evaluate cloud access controls, logging policies, and incident response playbooks.',
        'Deliver executive audit readiness reports and remediation checklists.',
      ],
      qualifications: [
        '4+ years in cybersecurity compliance (SOC 2, ISO 27001, HIPAA).',
        'CISA or CISSP certification preferred.',
      ],
      skillsRequired: ['SOC 2', 'ISO 27001', 'Cloud Governance', 'Risk Assessment'],
      applicationDeadline: daysAhead(24),
      isActive: true,
      isFeatured: false,
      isReported: false,
      viewsCount: 109,
      createdAt: daysAgo(11),
      updatedAt: daysAgo(11),
    },
  ];

  const applications: JobApplication[] = [
    {
      id: 'app-demo-1',
      jobId: 'job-1',
      candidateId: demoCandidateProfileId,
      resumeId: 'res-demo-1',
      coverLetter: 'Excited to bring 4 years of React, TypeScript, and PostgreSQL observability engineering to Vanguard Cloud Systems.',
      status: 'Interview Scheduled',
      recruiterNotes: 'Strong full-stack portfolio and Berkeley EECS background. Advancing to technical panel.',
      createdAt: daysAgo(5),
      updatedAt: daysAgo(1),
    },
    {
      id: 'app-demo-2',
      jobId: 'job-2',
      candidateId: demoCandidateProfileId,
      resumeId: 'res-demo-1',
      coverLetter: 'Passionate about high-performance storefront architecture and design systems.',
      status: 'Under Review',
      recruiterNotes: 'Initial screen looks promising.',
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
  ];

  const interviews: InterviewItem[] = [
    {
      id: 'int-demo-1',
      applicationId: 'app-demo-1',
      scheduledAt: new Date(Date.now() + 3 * 86400000).toISOString(),
      durationMinutes: 45,
      interviewType: 'Technical Assessment',
      meetingLink: 'https://meet.careerhub.example/vanguard-tech-panel',
      notes: 'System architecture & TypeScript live pairing session with Elena Vance and Staff Platform Engineer.',
      status: 'Scheduled',
      createdAt: daysAgo(1),
    },
  ];

  const savedJobs: SavedJob[] = [
    {
      id: 'sav-demo-1',
      jobId: 'job-3',
      candidateId: demoCandidateProfileId,
      createdAt: daysAgo(2),
    },
  ];

  const savedSearches: SavedSearch[] = [
    {
      id: 'ss-demo-1',
      candidateId: demoCandidateProfileId,
      label: 'Remote Senior TypeScript Roles',
      query: 'Engineer',
      location: 'Remote',
      category: 'software-development',
      createdAt: daysAgo(3),
    },
  ];

  const notifications: NotificationItem[] = [
    {
      id: 'notif-1',
      userId: demoCandidateId,
      title: 'Interview Scheduled with Vanguard Cloud Systems',
      message: 'Your Technical Assessment for Senior Full-Stack Engineer (Platform) has been scheduled.',
      type: 'success',
      link: '/candidate/applications',
      isRead: false,
      createdAt: daysAgo(1),
    },
    {
      id: 'notif-2',
      userId: demoRecruiter1Id,
      title: 'New Candidate Application',
      message: 'Arjun Mehta applied for Senior Full-Stack Engineer (Platform).',
      type: 'info',
      link: '/recruiter/applicants',
      isRead: false,
      createdAt: daysAgo(5),
    },
  ];

  return {
    users,
    candidateProfiles,
    companies,
    recruiterProfiles,
    categories,
    jobs,
    resumes,
    applications,
    savedJobs,
    savedSearches,
    education,
    workExperience,
    skills,
    certifications,
    interviews,
    notifications,
    contactMessages: [],
    newsletterSubscribers: [],
    adminClaimed: false,
  };
}

let cachedDb: CareerHubDatabase | null = null;

export function getDb(): CareerHubDatabase {
  if (cachedDb) return cachedDb;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      cachedDb = JSON.parse(raw) as CareerHubDatabase;
      return cachedDb;
    }
  } catch (err) {
    console.error('Failed to load local CareerHub store, re-seeding:', err);
  }
  cachedDb = createSeedData();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: CareerHubDatabase): void {
  cachedDb = db;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error('Failed to persist local CareerHub store:', err);
  }
}

export function computeCandidateCompletion(
  user: User,
  profile: CandidateProfile,
  eduCount: number,
  expCount: number,
  skillsCount: number,
  resumesCount: number,
): number {
  let score = 15; // Account created
  if (profile.headline.trim().length > 5) score += 10;
  if (profile.bio.trim().length > 20) score += 10;
  if (profile.location.trim().length > 1) score += 10;
  if (profile.phone.trim().length > 5) score += 5;
  if (user.avatarUrl) score += 10;
  if (eduCount > 0) score += 10;
  if (expCount > 0) score += 10;
  if (skillsCount > 0) score += 10;
  if (resumesCount > 0) score += 10;
  return Math.min(100, score);
}
