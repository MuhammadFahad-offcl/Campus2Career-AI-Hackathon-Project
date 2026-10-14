/**
 * Renders a CandidateProfile into a plain-text resume document — the
 * downloadable artifact behind "Auto-Rewrite Full Resume" → Download as
 * Text, and the content source for the Word (.docx) export.
 *
 * Pure formatting only; it never changes wording, so anything the candidate
 * approved (via applySuggestionsToProfile) reaches the document unchanged.
 */

import type {
  CandidateProfile,
  Experience,
  Project,
  Education,
  Certification,
  Achievement,
} from "@/types";

function heading(title: string): string {
  return `${title.toUpperCase()}\n${"-".repeat(title.length)}`;
}

function formatDateRange(start: string, end: string): string {
  if (!start && !end) return "";
  if (!end) return start;
  if (!start) return end;
  return `${start} – ${end}`;
}

/**
 * All skills in one deduplicated, display-friendly list — mirrors the
 * dedup logic in lib/ai/resume-rewriter.ts's formatAllSkills, duplicated
 * here (per this codebase's established per-file-helper convention) since
 * that one is shaped for the AI prompt, not for a human-readable document.
 */
function dedupedSkillNames(profile: CandidateProfile): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const s of [...profile.skills, ...profile.softSkills, ...profile.technologies]) {
    const key = s.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(s.name);
  }
  return names;
}

function formatExperienceEntry(exp: Experience): string {
  const lines: string[] = [];
  const dateRange = formatDateRange(exp.startDate, exp.endDate);
  const titleParts = [exp.role, exp.company].filter(Boolean).join(" — ");
  lines.push([titleParts, dateRange && `(${dateRange})`].filter(Boolean).join(" "));
  if (exp.description) lines.push(exp.description);
  for (const h of exp.highlights) lines.push(`  • ${h}`);
  if (exp.technologies.length > 0) {
    lines.push(`  Technologies: ${exp.technologies.join(", ")}`);
  }
  return lines.filter(Boolean).join("\n");
}

function formatProjectEntry(proj: Project): string {
  const lines: string[] = [];
  lines.push(proj.name);
  if (proj.description) lines.push(proj.description);
  for (const h of proj.highlights) lines.push(`  • ${h}`);
  if (proj.technologies.length > 0) {
    lines.push(`  Technologies: ${proj.technologies.join(", ")}`);
  }
  if (proj.links.length > 0) lines.push(`  Links: ${proj.links.join(", ")}`);
  return lines.filter(Boolean).join("\n");
}

function formatEducationEntry(edu: Education): string {
  const lines: string[] = [];
  const dateRange = formatDateRange(edu.startDate, edu.endDate);
  const degreeField = [edu.degree, edu.field].filter(Boolean).join(" in ");
  const header = [degreeField, edu.institution && `— ${edu.institution}`, dateRange && `(${dateRange})`]
    .filter(Boolean)
    .join(" ");
  lines.push(header);
  if (edu.gpa) lines.push(`  GPA: ${edu.gpa}`);
  if (edu.coursework.length > 0) lines.push(`  Coursework: ${edu.coursework.join(", ")}`);
  for (const h of edu.highlights) lines.push(`  • ${h}`);
  return lines.filter(Boolean).join("\n");
}

function formatCertificationEntry(cert: Certification): string {
  const parts = [cert.name, cert.issuer && `— ${cert.issuer}`, cert.date && `(${cert.date})`];
  return parts.filter(Boolean).join(" ");
}

/**
 * One line per achievement. The date is left out when the title already
 * contains it, so "University Hackathon 2025" never becomes
 * "University Hackathon 2025 (2025)".
 */
function achievementLine(ach: Achievement): string {
  const showDate = ach.date && !ach.title.includes(ach.date);
  const header = [ach.title, showDate && `(${ach.date})`].filter(Boolean).join(" ");
  return ach.description ? `${header}: ${ach.description}` : header;
}

export type ResumeSectionKey =
  | "summary"
  | "experience"
  | "projects"
  | "education"
  | "skills"
  | "certifications"
  | "achievements"
  | "languages";

/**
 * The order sections appear in, shared by the on-screen preview, the text
 * download and the Word download so all three match. A candidate with no
 * work experience (most students) gets Education before Projects, which is
 * the usual layout for a student resume.
 */
export function resumeSectionOrder(profile: CandidateProfile): ResumeSectionKey[] {
  const middle: ResumeSectionKey[] =
    profile.experience.length > 0
      ? ["experience", "projects", "education"]
      : ["education", "projects"];
  return ["summary", ...middle, "skills", "certifications", "achievements", "languages"];
}

/**
 * Render a CandidateProfile as a clean, plain-text resume — ready to
 * download, paste into an ATS form, or use as a base for further editing.
 */
export function formatProfileAsPlainText(profile: CandidateProfile): string {
  const sections: string[] = [];

  const headerLines = [profile.fullName || "Resume"];
  const contact = [profile.email, profile.phone, profile.location]
    .filter(Boolean)
    .join(" | ");
  if (contact) headerLines.push(contact);
  const links = [
    profile.links.linkedin,
    profile.links.github,
    profile.links.portfolio,
    ...profile.links.other,
  ].filter((l): l is string => Boolean(l));
  if (links.length > 0) headerLines.push(links.join(" | "));
  sections.push(headerLines.join("\n"));

  const skillNames = dedupedSkillNames(profile);
  const render: Record<ResumeSectionKey, () => string | null> = {
    summary: () => (profile.summary ? `${heading("Summary")}\n${profile.summary}` : null),
    experience: () =>
      profile.experience.length > 0
        ? `${heading("Experience")}\n${profile.experience.map(formatExperienceEntry).join("\n\n")}`
        : null,
    projects: () =>
      profile.projects.length > 0
        ? `${heading("Projects")}\n${profile.projects.map(formatProjectEntry).join("\n\n")}`
        : null,
    education: () =>
      profile.education.length > 0
        ? `${heading("Education")}\n${profile.education.map(formatEducationEntry).join("\n\n")}`
        : null,
    skills: () => (skillNames.length > 0 ? `${heading("Skills")}\n${skillNames.join(", ")}` : null),
    certifications: () =>
      profile.certifications.length > 0
        ? `${heading("Certifications")}\n${profile.certifications.map(formatCertificationEntry).join("\n")}`
        : null,
    achievements: () =>
      profile.achievements.length > 0
        ? `${heading("Achievements")}\n${profile.achievements.map((a) => `  • ${achievementLine(a)}`).join("\n")}`
        : null,
    languages: () =>
      profile.languages.length > 0 ? `${heading("Languages")}\n${profile.languages.join(", ")}` : null,
  };

  for (const key of resumeSectionOrder(profile)) {
    const block = render[key]();
    if (block) sections.push(block);
  }

  return sections.join("\n\n");
}

export { dedupedSkillNames, achievementLine };
