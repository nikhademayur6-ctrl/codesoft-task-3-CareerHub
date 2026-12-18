import React, { useEffect, useState } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../context/RouterContext.tsx';
import type { Job, ResumeItem } from '../types/careerhub.ts';

interface ApplyModalProps {
  job: Job | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function ApplyModal({ job, onClose, onSuccess }: ApplyModalProps) {
  const { user, token, candidateProfile, apiFetch, refreshSession, notify } = useAuth();
  const { navigate } = useRouter();
  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [coverLetter, setCoverLetter] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (candidateProfile?.resumes.length) {
      const primary = candidateProfile.resumes.find((r) => r.isPrimary) || candidateProfile.resumes[0];
      setSelectedResumeId(primary.id);
    } else {
      setSelectedResumeId('');
    }
    setError('');
  }, [candidateProfile, job]);

  if (!job) return null;

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', file.name.replace(/\.[^.]+$/, ''));
      formData.append('isPrimary', 'true');

      const res = await fetch('/api/upload/resume', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Resume upload failed');

      const newResume = data.resume as ResumeItem;
      await refreshSession();
      setSelectedResumeId(newResume.id);
      notify('Resume uploaded to your profile', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload resume');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResumeId) {
      setError('Please select or upload a resume before submitting.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/applications', {
        method: 'POST',
        body: JSON.stringify({
          jobId: job.id,
          resumeId: selectedResumeId,
          coverLetter,
        }),
      });
      notify(`Application submitted for ${job.title}`, 'success');
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Application failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#102A56] dark:text-white">
              Apply for {job.title}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              {job.company?.name} · {job.location}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!user ? (
          <div className="space-y-4 py-2">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Sign in with a Job Seeker account to attach your resume and track application status updates in real time.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/login');
                }}
                className="px-4 py-2 rounded-lg bg-[#2563EB] text-white text-sm font-semibold hover:bg-blue-700"
              >
                Sign In to Apply
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/register/candidate');
                }}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
              >
                Create Candidate Account
              </button>
            </div>
          </div>
        ) : user.role !== 'CANDIDATE' ? (
          <div className="space-y-3 py-2">
            <p className="text-sm text-amber-700 dark:text-amber-300">
              You are currently signed in as {user.role.toLowerCase()}. Please switch to a Candidate account to submit job applications.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-[#102A56] dark:text-slate-200">
                  Select Resume (PDF / DOCX)
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-cyan-400 cursor-pointer hover:underline">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Uploading...' : 'Upload New'}</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={handleResumeUpload}
                    disabled={uploading}
                    className="sr-only"
                  />
                </label>
              </div>

              {candidateProfile?.resumes.length ? (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {candidateProfile.resumes.map((r) => (
                    <label
                      key={r.id}
                      className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                        selectedResumeId === r.id
                          ? 'border-[#2563EB] bg-[#F4F7FC] dark:bg-slate-800'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="resumeId"
                        value={r.id}
                        checked={selectedResumeId === r.id}
                        onChange={() => setSelectedResumeId(r.id)}
                        className="accent-[#2563EB]"
                      />
                      <FileText className="w-4 h-4 text-[#2563EB] dark:text-cyan-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{r.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {r.fileName} · {(r.fileSizeBytes / 1024).toFixed(0)} KB
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 p-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700">
                  No resumes uploaded yet. Use "Upload New" above to attach a PDF or DOCX resume.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#102A56] dark:text-slate-200">
                Cover Letter / Introduction (Optional)
              </label>
              <textarea
                rows={4}
                value={coverLetter}
                onChange={(e) => setCoverLetter(e.target.value)}
                placeholder="Briefly share why your background fits this role..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedResumeId}
                className="px-5 py-2 rounded-lg bg-[#2563EB] text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {submitting ? 'Submitting...' : 'Submit Application'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
