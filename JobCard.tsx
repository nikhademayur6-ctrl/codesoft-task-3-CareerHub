import { Bookmark, Building2, CheckCircle2, MapPin } from 'lucide-react';
import type { Job } from '../types/careerhub.ts';

interface JobCardProps {
  job: Job;
  onOpen: (jobId: string) => void;
  onApply: (job: Job) => void;
  onToggleSave: (jobId: string) => void;
}

export function formatSalary(min: number, max: number) {
  const fmt = (v: number) => `$${Math.round(v / 1000)}k`;
  return `${fmt(min)} – ${fmt(max)}`;
}

export function formatRelativeDate(iso: string) {
  const diffDays = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return '1 day ago';
  if (diffDays < 30) return `${diffDays} days ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function JobCard({ job, onOpen, onApply, onToggleSave }: JobCardProps) {
  const initials = (job.company?.name || 'CH')
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <article className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 hover:border-[#2563EB]/50 dark:hover:border-cyan-500/50 transition-colors">
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {job.company?.logoUrl ? (
              <img
                src={job.company.logoUrl}
                alt={`${job.company.name} logo`}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-lg bg-[#F4F7FC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-display font-bold text-sm text-[#102A56] dark:text-cyan-300 shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
                <Building2 className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{job.company?.name || 'Verified Employer'}</span>
                {job.company?.isVerified && (
                  <CheckCircle2
                    aria-label="Verified company"
                    className="w-3.5 h-3.5 text-[#2563EB] dark:text-cyan-400 shrink-0"
                  />
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {job.category?.name || 'General'} · Posted {formatRelativeDate(job.createdAt)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggleSave(job.id)}
            aria-label={job.isSaved ? 'Remove from saved jobs' : 'Save job'}
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
              job.isSaved
                ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB] dark:text-cyan-400 dark:border-cyan-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-[#2563EB] dark:hover:text-cyan-400'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${job.isSaved ? 'fill-current' : ''}`} />
          </button>
        </div>

        <div>
          <button
            type="button"
            onClick={() => onOpen(job.id)}
            className="text-left font-display text-lg font-semibold text-[#102A56] dark:text-white group-hover:text-[#2563EB] dark:group-hover:text-cyan-400 transition-colors leading-snug"
          >
            {job.title}
          </button>

          {/* Clean unboxed metadata per Zero-Pill Discipline */}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-slate-400" />
              {job.location}
            </span>
            <span aria-hidden="true">·</span>
            <span>{job.workMode}</span>
            <span aria-hidden="true">·</span>
            <span>{job.employmentType}</span>
            <span aria-hidden="true">·</span>
            <span>{job.experienceLevel} ({job.minExperienceYears}+ yrs)</span>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
          {job.description}
        </p>
      </div>

      <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <span className="font-mono tabular-nums text-sm font-semibold text-[#102A56] dark:text-slate-100">
            {formatSalary(job.salaryMin, job.salaryMax)}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400"> / yr</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpen(job.id)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#172B4D] dark:text-slate-200 hover:bg-[#F4F7FC] dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Details
          </button>
          <button
            type="button"
            onClick={() => onApply(job)}
            disabled={job.hasApplied}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              job.hasApplied
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 cursor-default'
                : 'bg-[#2563EB] text-white hover:bg-blue-700'
            }`}
          >
            {job.hasApplied ? 'Applied' : 'Apply Now'}
          </button>
        </div>
      </div>
    </article>
  );
}
