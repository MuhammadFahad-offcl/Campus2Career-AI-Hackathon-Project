/**
 * Builds a downloadable Word document (.docx) from a CandidateProfile.
 *
 * This is intentionally a separate module from format-resume-text.ts so the
 * (comparatively large) `docx` library is only pulled into the browser
 * bundle when a user actually clicks "Download as Word" — see the dynamic
 * `import()` in components/rewritten-resume-view.tsx.
 *
 * Pure formatting only, same as format-resume-text.ts — no wording changes.
 *
 * Layout: one font (Calibri) throughout, section headings in small caps with
 * a thin rule under them, dates aligned to the right margin, compact bullets
 * and 0.75-inch margins, so the file opens in Word looking like a resume
 * rather than a default document.
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  LevelFormat,
  Packer,
  Paragraph,
  Tab,
  TabStopType,
  TextRun,
} from "docx";
import type {
  CandidateProfile,
  Experience,
  Project,
  Education,
  Certification,
  Achievement,
} from "@/types";
import {
  achievementLine,
  dedupedSkillNames,
  resumeSectionOrder,
  type ResumeSectionKey,
} from "./format-resume-text";

const FONT = "Calibri";
const INK = "1F2937";
const MUTED = "4B5563";
const BULLETS = "resume-bullets";

// A4 page, 0.75-inch margins: 11906 − 2 × 1080 twips of usable width.
const PAGE_MARGIN = 1080;
const RIGHT_EDGE = 11906 - 2 * PAGE_MARGIN;

function formatDateRange(start: string, end: string): string {
  if (!start && !end) return "";
  if (!end) return start;
  if (!start) return end;
  return `${start} – ${end}`;
}

function sectionHeading(text: string): Paragraph {
  return new Paragraph({
    children: [
      new TextRun({ text: text.toUpperCase(), bold: true, size: 22, color: INK, characterSpacing: 20 }),
    ],
    spacing: { before: 220, after: 100 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "9CA3AF", space: 2 } },
    keepNext: true,
  });
}

/** A bold entry title with its date range pushed to the right margin. */
function entryTitle(title: string, dateRange: string): Paragraph {
  return new Paragraph({
    children: [
      new TextRun({ text: title, bold: true }),
      ...(dateRange
        ? [new TextRun({ children: [new Tab(), dateRange], color: MUTED })]
        : []),
    ],
    tabStops: [{ type: TabStopType.RIGHT, position: RIGHT_EDGE }],
    spacing: { before: 120, after: 40 },
    keepNext: true,
  });
}

function bodyParagraph(text: string): Paragraph {
  return new Paragraph({ children: [new TextRun({ text })], spacing: { after: 60 } });
}

function labelledParagraph(label: string, text: string): Paragraph {
  return new Paragraph({
    children: [new TextRun({ text: `${label}: `, bold: true }), new TextRun({ text })],
    spacing: { after: 60 },
  });
}

function bullet(text: string): Paragraph {
  return new Paragraph({
    children: [new TextRun({ text })],
    numbering: { reference: BULLETS, level: 0 },
    spacing: { after: 40 },
  });
}

function experienceParagraphs(exp: Experience): Paragraph[] {
  const title = [exp.role, exp.company].filter(Boolean).join(" — ");
  const out = [entryTitle(title, formatDateRange(exp.startDate, exp.endDate))];
  if (exp.description) out.push(bodyParagraph(exp.description));
  for (const h of exp.highlights) out.push(bullet(h));
  if (exp.technologies.length > 0) {
    out.push(labelledParagraph("Technologies", exp.technologies.join(", ")));
  }
  return out;
}

function projectParagraphs(proj: Project): Paragraph[] {
  const out = [entryTitle(proj.name, "")];
  if (proj.description) out.push(bodyParagraph(proj.description));
  for (const h of proj.highlights) out.push(bullet(h));
  if (proj.technologies.length > 0) {
    out.push(labelledParagraph("Technologies", proj.technologies.join(", ")));
  }
  if (proj.links.length > 0) out.push(labelledParagraph("Links", proj.links.join(", ")));
  return out;
}

function educationParagraphs(edu: Education): Paragraph[] {
  const degreeField = [edu.degree, edu.field].filter(Boolean).join(" in ");
  const title = [degreeField, edu.institution].filter(Boolean).join(" — ");
  const out = [entryTitle(title, formatDateRange(edu.startDate, edu.endDate))];
  if (edu.gpa) out.push(labelledParagraph("GPA", edu.gpa));
  if (edu.coursework.length > 0) {
    out.push(labelledParagraph("Coursework", edu.coursework.join(", ")));
  }
  for (const h of edu.highlights) out.push(bullet(h));
  return out;
}

function certificationParagraph(cert: Certification): Paragraph {
  const parts = [cert.name, cert.issuer && `— ${cert.issuer}`, cert.date && `(${cert.date})`];
  return bullet(parts.filter(Boolean).join(" "));
}

function achievementParagraph(ach: Achievement): Paragraph {
  return bullet(achievementLine(ach));
}

/**
 * Build a formatted Word document (.docx) for a CandidateProfile and return
 * it as a browser Blob, ready for a download link.
 */
export async function buildResumeDocument(profile: CandidateProfile): Promise<Blob> {
  const children: Paragraph[] = [];

  children.push(
    new Paragraph({
      children: [new TextRun({ text: profile.fullName || "Resume", bold: true, size: 36, color: INK })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
    })
  );

  const contact = [profile.email, profile.phone, profile.location].filter(Boolean).join("  |  ");
  if (contact) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: contact, size: 19, color: MUTED })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
      })
    );
  }

  const links = [
    profile.links.linkedin,
    profile.links.github,
    profile.links.portfolio,
    ...profile.links.other,
  ].filter((l): l is string => Boolean(l));
  if (links.length > 0) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: links.join("  |  "), size: 19, color: MUTED })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
      })
    );
  }

  const skillNames = dedupedSkillNames(profile);
  const sections: Record<ResumeSectionKey, () => Paragraph[]> = {
    summary: () =>
      profile.summary ? [sectionHeading("Summary"), bodyParagraph(profile.summary)] : [],
    experience: () =>
      profile.experience.length > 0
        ? [sectionHeading("Experience"), ...profile.experience.flatMap(experienceParagraphs)]
        : [],
    projects: () =>
      profile.projects.length > 0
        ? [sectionHeading("Projects"), ...profile.projects.flatMap(projectParagraphs)]
        : [],
    education: () =>
      profile.education.length > 0
        ? [sectionHeading("Education"), ...profile.education.flatMap(educationParagraphs)]
        : [],
    skills: () =>
      skillNames.length > 0 ? [sectionHeading("Skills"), bodyParagraph(skillNames.join(", "))] : [],
    certifications: () =>
      profile.certifications.length > 0
        ? [sectionHeading("Certifications"), ...profile.certifications.map(certificationParagraph)]
        : [],
    achievements: () =>
      profile.achievements.length > 0
        ? [sectionHeading("Achievements"), ...profile.achievements.map(achievementParagraph)]
        : [],
    languages: () =>
      profile.languages.length > 0
        ? [sectionHeading("Languages"), bodyParagraph(profile.languages.join(", "))]
        : [],
  };
  for (const key of resumeSectionOrder(profile)) children.push(...sections[key]());

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 21, color: INK },
          paragraph: { spacing: { line: 264 } },
        },
      },
    },
    numbering: {
      config: [
        {
          reference: BULLETS,
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "•",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 340, hanging: 220 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN, right: PAGE_MARGIN },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}
