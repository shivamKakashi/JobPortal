/**
 * Builds the database schema reference from the Drizzle schema, so field names, types,
 * keys and defaults always match the code. Descriptions live in DOCS below.
 *
 *   npm run docs:schema   → ../docs/database-schema.html
 */
import { getTableConfig, PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import { is, SQL } from 'drizzle-orm';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as schema from '../src/db/schema';

type TableDoc = { summary: string; notes?: string[]; cols?: Record<string, string> };
type Group = { id: string; title: string; intro: string; tables: Record<string, TableDoc> };

const COMMON: Record<string, string> = {
  id: 'Unique ID of the row (UUID, generated automatically).',
  createdAt: 'When the row was created.',
  updatedAt: 'When the row last changed (kept current by a database trigger).',
  version: 'Edit counter, increased on every change. The API sends it as the ETag and requires If-Match on edits, so two people cannot overwrite each other.',
  createdBy: 'User who created the row.',
  userId: 'The user this row belongs to.',
  companyId: 'The company this row belongs to.',
  deletedAt: 'Set when the row is deleted. The row is kept for history but hidden everywhere.',
};

const GROUPS: Group[] = [
  {
    id: 'identity',
    title: 'Accounts and sign-in',
    intro: 'Every person who can sign in, plus the records that keep them signed in and the one-time links sent by email.',
    tables: {
      users: {
        summary: 'Every account: students, recruiters, HiLabs HR and HiLabs Admin. The role column decides what the person can do.',
        notes: [
          'Emails are stored in lowercase.',
          'An ACTIVE user must have a password.',
          'A student row is created only after the student proves they own the email.',
        ],
        cols: {
          email: 'Sign-in email address. Unique, lowercase.',
          passwordHash: 'Argon2 hash of the password. Empty until the account is activated. The real password is never stored.',
          role: 'What kind of user this is.',
          status: 'PENDING_ACTIVATION until a password is set, then ACTIVE. DEACTIVATED users cannot sign in.',
          name: 'Display name.',
          emailVerifiedAt: 'When the user proved they own the email.',
          failedLoginCount: 'Wrong-password attempts in a row. Reset on a successful sign-in.',
          lockedUntil: 'Sign-in is blocked until this time after too many wrong passwords.',
          lastLoginAt: 'Most recent successful sign-in.',
          passwordChangedAt: 'When the password was last set or changed.',
          deactivatedAt: 'When the account was deactivated.',
        },
      },
      refresh_sessions: {
        summary: 'One row per signed-in device or browser. Shown to the user under Settings → Sessions, where they can sign a device out.',
        cols: {
          id: 'Session ID. Carried inside the access token as the "sid" claim.',
          userAgent: 'Browser and device the session was started from.',
          ip: 'IP address at sign-in.',
          lastUsedAt: 'Last time this session refreshed its access token.',
          absoluteExpiresAt: 'Hard end of the session, however active it is.',
          revokedAt: 'When the session was signed out or revoked.',
          revokedReason: 'Why: sign-out, password change, suspected token theft, and so on.',
        },
      },
      refresh_tokens: {
        summary: 'Every refresh token ever issued for a session, stored only as a SHA-256 hash. Each refresh replaces the token.',
        notes: ['If an already-replaced token is used again, it was probably stolen, and the whole session is revoked.'],
        cols: {
          sessionId: 'Session this token belongs to.',
          tokenHash: 'SHA-256 hash of the token in the browser cookie.',
          rotatedAt: 'When this token was swapped for a newer one. Set means it must not be used again.',
        },
      },
      api_tokens: {
        summary: 'Personal access tokens that let an AI tool (Claude, Codex, Antigravity and others) act as the user over MCP. Created under Settings → AI assistants.',
        notes: [
          'Only the SHA-256 hash is stored. The raw token is shown once, when it is created.',
          'A token works only on the MCP endpoint, never on the rest of the API, and stops working when it expires, is revoked, or its owner is deactivated.',
        ],
        cols: {
          name: 'Label the user gave the token, such as the tool it is used in.',
          tokenHash: 'SHA-256 hash of the token.',
          tokenPrefix: 'First characters of the token, shown in the list so the user can tell tokens apart.',
          allowWrites: 'false: the token can only read. true: it can also make changes, such as applying to a job.',
          lastUsedAt: 'Last time the token was used, updated at most once a minute.',
          expiresAt: 'When the token stops working.',
          revokedAt: 'When the user revoked it.',
        },
      },
      oauth_clients: {
        summary: 'AI apps (Claude, ChatGPT and others) that can ask users for MCP access through OAuth sign-in.',
        notes: [
          'dcr rows are created by dynamic client registration. cimd rows cache a Client ID Metadata Document, whose HTTPS URL is the client id; it is fetched again after an hour.',
          'Every client is public: no client secret, PKCE (S256) required.',
        ],
        cols: {
          id: 'The client_id. A generated id for dcr clients, the metadata document URL for cimd clients.',
          kind: 'dcr (registered itself) or cimd (identified by its metadata document URL).',
          name: 'App name shown on the consent page. Self-chosen for dcr clients.',
          clientUri: 'Homepage the app declared, if any.',
          redirectUris: 'Where the browser may be sent back to. Loopback (localhost) entries match any port.',
          metadataFetchedAt: 'When the metadata document was last fetched (cimd only).',
        },
      },
      oauth_authorization_requests: {
        summary: 'One sign-in attempt from an AI app: created at /oauth/authorize, answered on the consent page, then exchanged once for tokens.',
        notes: [
          'A request expires after 10 minutes and can be answered once. The code it produces lasts 2 minutes.',
          'Only the SHA-256 hash of the code is stored. A code used twice revokes the grant from its first use.',
        ],
        cols: {
          clientId: 'App that asked.',
          redirectUri: 'Exact redirect URI from the request; the token request must match it.',
          state: 'Value the app sent, returned unchanged.',
          codeChallenge: 'PKCE S256 challenge; the token request must present the matching verifier.',
          scope: 'Scopes the app asked for (mcp:read, mcp:write).',
          resource: 'MCP server the token is for (RFC 8707).',
          expiresAt: 'When the request stops being answerable.',
          userId: 'User who answered.',
          allowWrites: 'Whether the user allowed changes.',
          codeHash: 'SHA-256 hash of the authorization code.',
          codeExpiresAt: 'When the code stops working.',
          decidedAt: 'When the user allowed or denied.',
          usedAt: 'When the code was exchanged for tokens.',
          grantId: 'Grant created from the code.',
        },
      },
      oauth_grants: {
        summary: 'A user’s approval of one AI app, listed under Settings → AI assistants → Connected apps. Disconnecting revokes it and every token under it.',
        cols: {
          clientId: 'App that was approved.',
          clientName: 'App name at the time of approval.',
          allowWrites: 'Whether the app may make changes (mcp:write).',
          scope: 'Scopes granted.',
          resource: 'MCP server the tokens are for.',
          lastUsedAt: 'Last time the app used a token, updated at most once a minute.',
          revokedAt: 'When it was disconnected or revoked.',
          revokedReason: 'USER_REVOKED, CODE_REUSED or REFRESH_REUSED.',
        },
      },
      oauth_tokens: {
        summary: 'Access tokens (1 hour) and refresh tokens (90 days) under a grant, stored only as SHA-256 hashes.',
        notes: ['Refresh tokens rotate on every use. Presenting an already-rotated one revokes the whole grant, because it was probably stolen.'],
        cols: {
          grantId: 'Grant the token belongs to.',
          kind: 'access or refresh.',
          tokenHash: 'SHA-256 hash of the token.',
          expiresAt: 'When the token stops working.',
          rotatedAt: 'When a refresh token was swapped for a new one. Set means it must not be used again.',
        },
      },
      one_time_tokens: {
        summary: 'Single-use links sent by email: student registration, email verification, account activation and password reset.',
        notes: ['Only the hash is stored. The real token exists only in the email.'],
        cols: {
          purpose: 'What the link is for.',
          tokenHash: 'SHA-256 hash of the token in the link.',
          email: 'Address the link was sent to.',
          userId: 'Account the link is for, when the account already exists.',
          payload: 'Extra data needed to finish the action (for example, the allowlist entry being claimed).',
          expiresAt: 'The link stops working after this time.',
          usedAt: 'When the link was used. A used link cannot be used again.',
        },
      },
    },
  },
  {
    id: 'files',
    title: 'Files',
    intro: 'Every uploaded file: resumes, profile photos, company logos and allowlist CSVs. The bytes live in storage (R2, or the local .storage folder in development); this table holds the details.',
    tables: {
      files: {
        summary: 'One row per uploaded file. A file is served only when its status is READY and its virus scan is CLEAN.',
        notes: [
          'Uploads happen in two steps: the API hands out a signed upload link, the browser uploads the file, then the API checks it.',
          'The scan worker checks the real file type from its first bytes, then runs the virus scan.',
        ],
        cols: {
          ownerUserId: 'Who uploaded the file.',
          purpose: 'What the file is for. This sets the allowed types and size limit.',
          filename: 'Original file name, shown when downloading.',
          declaredContentType: 'File type the browser claimed at upload.',
          detectedContentType: 'File type found by reading the file itself. Used when serving it.',
          sizeBytes: 'Size in bytes.',
          storageKey: 'Path of the file in storage, e.g. resume/<user id>/<file id>.',
          status: 'AWAITING_UPLOAD → PENDING (being checked) → READY, or REJECTED.',
          virusScanStatus: 'Result of the virus scan.',
          rejectedReason: 'Why the file was rejected, shown to the uploader.',
          uploadedAt: 'When the upload finished.',
          scannedAt: 'When the checks finished.',
        },
      },
    },
  },
  {
    id: 'admission',
    title: 'Student admission',
    intro: 'Who is allowed to sign up as a student. HiLabs imports learner emails; a student can register only if their email is on this list.',
    tables: {
      programs: {
        summary: 'HiLabs program catalog (courses that ENROLLED learners belong to).',
        cols: {
          code: 'Short unique program code, e.g. FSWD-24.',
          name: 'Program name.',
          status: 'ACTIVE or COMPLETED.',
        },
      },
      student_email_imports: {
        summary: 'One row per CSV import of learner emails, with its progress and the rows that failed.',
        cols: {
          fileId: 'The uploaded CSV file.',
          status: 'PROCESSING, COMPLETED or FAILED.',
          defaults: 'Values applied to every row that leaves them blank (learner type, program, batch year, cohort).',
          totalRows: 'Rows in the CSV.',
          added: 'Rows added to the allowlist.',
          duplicates: 'Rows skipped because the email was already listed.',
          invalid: 'Rows skipped because they had errors.',
          errors: 'Each failed row: row number, email and error code.',
          completedAt: 'When the import finished.',
        },
      },
      student_allowlist_entries: {
        summary: 'Every email allowed to register as a student, with the learner details HiLabs knows.',
        notes: [
          'ENROLLED learners must have a program; PLACEMENT_SUPPORT learners must not.',
          'Claiming an entry and creating the account happen in one transaction, so an email can only be used once.',
        ],
        cols: {
          email: 'Learner email. Unique, lowercase.',
          firstName: 'First name, if known.',
          lastName: 'Last name, if known.',
          rollNumber: 'HiLabs roll number, if any.',
          learnerType: 'ENROLLED (in a HiLabs program) or PLACEMENT_SUPPORT (placement help only).',
          programId: 'Program for ENROLLED learners.',
          cohort: 'Cohort or section name.',
          batchYear: 'Graduation or batch year.',
          status: 'AVAILABLE (can register), CLAIMED (account created) or REVOKED.',
          importId: 'The CSV import that added this entry, if any.',
          claimedByUserId: 'The student account created from this entry.',
          claimedAt: 'When the student registered.',
          revokedAt: 'When HiLabs removed access.',
          revokedBy: 'Who removed access.',
        },
      },
    },
  },
  {
    id: 'students',
    title: 'Student profiles',
    intro: 'Everything a student fills in. Profile completion (the percentage) is calculated from these tables.',
    tables: {
      student_profiles: {
        summary: 'One row per student: personal details, learner details and privacy settings.',
        notes: ['learnerType, programId, cohort and batchYear are copied from the allowlist, and the student cannot change them.'],
        cols: {
          userId: 'The student. Also the primary key: one profile per student.',
          firstName: 'First name.',
          lastName: 'Last name.',
          phone: 'Phone number. Hidden from recruiters until the company reaches its contact-reveal stage.',
          headline: 'One-line summary, e.g. "Backend developer · Node.js".',
          bio: 'Longer About me text.',
          location: 'Current city.',
          dateOfBirth: 'Date of birth. Never shared with companies.',
          profilePhotoFileId: 'Profile photo file.',
          profileData: 'Links: GitHub, LinkedIn, portfolio.',
          experienceLevel: 'FRESHER or EXPERIENCED.',
          discoverable: 'Whether recruiters can find the student in talent search.',
          learnerType: 'Copied from the allowlist.',
          programId: 'Copied from the allowlist.',
          cohort: 'Copied from the allowlist.',
          batchYear: 'Copied from the allowlist.',
          currentResumeId: 'Resume used by default when applying.',
          skillsVersion: 'Edit counter for the skills list, so skills have their own If-Match check.',
        },
      },
      student_educations: {
        summary: 'Education history: one row per school, college or degree.',
        notes: ['The end date cannot be before the start date.'],
        cols: {
          institution: 'School or college name.',
          degree: 'Degree, e.g. B.Tech.',
          fieldOfStudy: 'Subject, e.g. Computer Science.',
          startDate: 'Start date.',
          endDate: 'End date. Empty if still studying.',
          grade: 'Grade, CGPA or percentage, as text.',
          description: 'Extra details.',
        },
      },
      student_experiences: {
        summary: 'Work history: jobs and internships. A job\'s minimum experience is checked against the total time here.',
        notes: ['A current role has no end date; a past role must have one, on or after the start date.'],
        cols: {
          companyName: 'Employer.',
          title: 'Job title.',
          type: 'Full-time, internship, freelance and so on. Jobs can choose whether internships count towards experience.',
          location: 'Where the work was.',
          startDate: 'Start date.',
          endDate: 'End date. Empty for the current role.',
          isCurrent: 'Whether the student still works here.',
          description: 'What they did.',
        },
      },
      student_projects: {
        summary: 'Projects the student wants to show.',
        cols: {
          title: 'Project name.',
          description: 'What the project does.',
          url: 'Live link.',
          repoUrl: 'Code repository link.',
          technologies: 'List of technologies used.',
          startDate: 'Start date.',
          endDate: 'End date.',
        },
      },
      student_certifications: {
        summary: 'Certificates and courses.',
        cols: {
          name: 'Certificate name.',
          issuer: 'Who issued it.',
          issueDate: 'Date issued.',
          expiryDate: 'Date it expires, if it does.',
          credentialId: 'Certificate ID.',
          credentialUrl: 'Link to verify it.',
        },
      },
      skills: {
        summary: 'The HiLabs skill catalog, shared by student profiles and jobs. Managed by HiLabs staff under Admin → Catalog.',
        cols: {
          name: 'Skill name as shown, e.g. "Node.js".',
          normalizedName: 'Lowercase name without extra spaces, used to stop duplicates such as "node.js" and "Node.JS".',
        },
      },
      student_skills: {
        summary: 'Which catalog skills each student has. One row per student + skill.',
        cols: { skillId: 'The skill.' },
      },
      student_preferences: {
        summary: 'What kind of work the student wants. Used for job suggestions.',
        cols: {
          preferredLocations: 'Cities the student would work in.',
          workModes: 'Onsite, remote and/or hybrid.',
          employmentTypes: 'Full-time, part-time, internship and/or contract.',
          expectedSalaryMin: 'Lowest salary the student expects.',
          expectedSalaryCurrency: 'Currency of the expected salary.',
          availableFrom: 'Earliest start date.',
          openToRelocate: 'Whether the student would move cities.',
        },
      },
      student_resumes: {
        summary: 'The student\'s resumes. A student can keep several and choose one as current.',
        cols: {
          fileId: 'The resume file.',
          label: 'Optional name, e.g. "Backend roles".',
        },
      },
      resume_parses: {
        summary: 'Text and details read from a resume (resume_parsing feature). Each resume is parsed once and the result kept here.',
        cols: {
          resumeId: 'The resume. Also the primary key.',
          fileId: 'The file that was read.',
          status: 'PARSED, NO_TEXT (for example a scanned image) or FAILED.',
          text: 'All text found in the resume.',
          parsed: 'Details found: emails, phones, links, catalog skills, sections, word count and a text preview.',
          error: 'Why reading failed.',
          parsedAt: 'When it was read.',
        },
      },
    },
  },
  {
    id: 'companies',
    title: 'Companies and recruiters',
    intro: 'Partner companies, how they join, their email domains and the recruiters who work for them.',
    tables: {
      company_registration_invitations: {
        summary: 'Route A: a private link HiLabs HR sends so a company admin can register their company themselves.',
        cols: {
          proposedCompanyName: 'Company name HiLabs expects.',
          contactEmail: 'Who the link was sent to.',
          preApproved: 'Skip HiLabs review: the company becomes ACTIVE as soon as it registers.',
          note: 'Internal note for HiLabs.',
          tokenHash: 'SHA-256 hash of the token in the link.',
          status: 'PENDING, ACCEPTED or REVOKED.',
          expiresAt: 'The link stops working after this time.',
          acceptedAt: 'When the company registered.',
          companyId: 'The company created from this invitation.',
          revokedAt: 'When HiLabs cancelled the link.',
          revokedBy: 'Who cancelled it.',
          extendedAt: 'When the expiry was last extended.',
        },
      },
      companies: {
        summary: 'Partner companies and their settings.',
        notes: [
          'Status moves PENDING_ADMIN → IN_REVIEW → ACTIVE or REJECTED, and ACTIVE ↔ SUSPENDED. A database trigger refuses any other change.',
          'Only HiLabs staff can approve, reject or suspend a company.',
        ],
        cols: {
          name: 'Company name.',
          website: 'Website.',
          location: 'Head office location.',
          linkedinUrl: 'LinkedIn page.',
          gstin: 'GST number, used in the background check.',
          description: 'About the company.',
          industry: 'Industry.',
          sizeRange: 'Number of employees, e.g. 51-200.',
          logoFileId: 'Logo file.',
          status: 'Where the company is in onboarding.',
          onboardingRoute: 'INVITE_LINK (Route A, self-registered) or HILABS_CREATED (Route B, created by HiLabs).',
          registrationInvitationId: 'The Route A invitation it registered with.',
          preApproved: 'Whether HiLabs review was skipped.',
          restrictHrInvitesToDomains: 'Only allow recruiter invites to the company\'s own email domains.',
          contactRevealStage: 'Stage at which recruiters see a candidate\'s email and phone (default SHORTLISTED).',
          talentScope: 'Which students the company may find in talent search (batch years, programs, cohorts, learner types). Empty lists mean no limit.',
          assignedPortalHrId: 'HiLabs HR person who looks after this company.',
          verificationChecklist: 'Background check ticks: website, LinkedIn and GSTIN checked.',
          verificationNote: 'Notes from the background check.',
          decidedBy: 'HiLabs staff member who approved or rejected the company.',
          decidedAt: 'When that decision was made.',
          decisionReason: 'Reason given for the decision.',
          statusReason: 'Reason for the current status, e.g. why it was suspended.',
        },
      },
      company_domains: {
        summary: 'Email domains a company owns, e.g. acme.com. Recruiters with these addresses are marked as company-domain users.',
        notes: ['A domain can belong to only one company. Free mail domains such as gmail.com are refused.'],
        cols: {
          domain: 'Domain name, lowercase.',
          verifiedAt: 'When HiLabs confirmed the company owns it.',
          verifiedBy: 'Who confirmed it.',
        },
      },
      hr_invitations: {
        summary: 'Invitations from a company admin to a recruiter. The recruiter must accept with exactly this email.',
        notes: ['Only one open invitation per company and email.'],
        cols: {
          email: 'Invited recruiter\'s email.',
          membershipRole: 'COMPANY_ADMIN or COMPANY_HR.',
          preApproved: 'Become an active member immediately on accepting, with no approval step.',
          tokenHash: 'SHA-256 hash of the token in the link.',
          status: 'PENDING, ACCEPTED or REVOKED.',
          expiresAt: 'The link stops working after this time.',
          invitedBy: 'Who sent the invitation.',
          acceptedAt: 'When it was accepted.',
          acceptedUserId: 'The account that accepted it.',
          revokedAt: 'When it was cancelled.',
        },
      },
      company_memberships: {
        summary: 'Which users work for which company, and in what role. A PENDING membership is a request waiting for a company admin.',
        notes: ['A company must always keep at least one active COMPANY_ADMIN; the database refuses to remove the last one.'],
        cols: {
          userId: 'The recruiter.',
          role: 'COMPANY_ADMIN (manages the team and settings) or COMPANY_HR (recruiting only).',
          status: 'PENDING, ACTIVE, REJECTED or DEACTIVATED.',
          invitationId: 'Invitation the membership came from.',
          decidedBy: 'Who approved or rejected the request.',
          decidedAt: 'When.',
          decisionReason: 'Reason given.',
        },
      },
      company_user_profiles: {
        summary: 'Recruiter profile details.',
        cols: {
          userId: 'The recruiter. Also the primary key.',
          designation: 'Job title, e.g. Talent Acquisition Lead.',
          phone: 'Phone number.',
          linkedinUrl: 'LinkedIn profile.',
          photoFileId: 'Profile photo file.',
        },
      },
    },
  },
  {
    id: 'jobs',
    title: 'Jobs and applications',
    intro: 'Job posts, the students who apply, and how each application moves through the hiring stages.',
    tables: {
      jobs: {
        summary: 'Job posts.',
        notes: [
          'Status moves DRAFT → PUBLISHED → CLOSED. A database trigger refuses any other change.',
          'Salary max must be at least salary min; openings must be more than 0.',
        ],
        cols: {
          title: 'Job title.',
          description: 'Full job description.',
          employmentType: 'Full-time, part-time, internship or contract.',
          workMode: 'Onsite, remote or hybrid.',
          locations: 'Cities.',
          openings: 'Number of people to hire.',
          salaryMin: 'Lowest salary.',
          salaryMax: 'Highest salary.',
          salaryCurrency: 'Salary currency.',
          salaryPeriod: 'Per hour, month or year.',
          salaryVisible: 'Whether students see the salary.',
          minExperienceMonths: 'Minimum work experience needed, in months.',
          countInternships: 'Whether internships count towards that experience.',
          eligibility: 'Which students may apply (batch years, programs, learner types). Empty lists mean everyone.',
          applicationDeadline: 'Last moment to apply.',
          status: 'DRAFT, PUBLISHED or CLOSED.',
          publishedAt: 'When it was published.',
          closedAt: 'When it was closed.',
          closedReason: 'Why it was closed.',
          createdBy: 'Recruiter who created the job.',
        },
      },
      job_skills: {
        summary: 'Skills a job asks for. One row per job + skill.',
        cols: {
          jobId: 'The job.',
          skillId: 'The skill.',
          mandatory: 'Required skill. Applicants without it are marked NOT_QUALIFIED (they can still apply).',
        },
      },
      saved_jobs: {
        summary: 'Jobs a student bookmarked.',
        cols: {
          jobId: 'The saved job.',
          deadlineReminderSentAt: 'When the 48-hours-before-deadline reminder was sent, so it is sent only once.',
        },
      },
      job_invitations: {
        summary: '"Invite to apply": a recruiter asks a student found in talent search to apply for a job. One invite per job + student.',
        cols: {
          jobId: 'The job.',
          studentUserId: 'The invited student.',
          invitedBy: 'Recruiter who sent it.',
          message: 'Personal message.',
        },
      },
      reapply_grants: {
        summary: 'One-time permission from HiLabs for a student to apply again to a job before the cooldown ends. Lapses after 14 days.',
        cols: {
          studentUserId: 'The student.',
          jobId: 'The job.',
          reason: 'Why the exception was granted.',
          grantedBy: 'HiLabs staff member who granted it.',
          expiresAt: 'The permission lapses after this time.',
          usedAt: 'When the student used it.',
        },
      },
      applications: {
        summary: 'A student\'s application to a job.',
        notes: [
          'A student can have only one open application per job. Closed applications stay as history.',
          'The stage can only move forward through the hiring steps. A database trigger refuses invalid moves.',
        ],
        cols: {
          jobId: 'The job.',
          companyId: 'The job\'s company, copied here for fast filtering.',
          studentUserId: 'The applicant.',
          resumeId: 'Resume chosen when applying.',
          resumeFileId: 'The exact resume file sent. It stays the same even if the student later changes their resumes.',
          coverLetter: 'Optional cover letter.',
          stage: 'APPLIED → UNDER_REVIEW → SHORTLISTED → INTERVIEW → OFFERED → HIRED, or REJECTED / WITHDRAWN.',
          snapshot: 'Copy of the student\'s profile at the moment they applied (no phone or date of birth). It never changes.',
          qualificationStatus: 'QUALIFIED or NOT_QUALIFIED against the job\'s mandatory skills and minimum experience.',
          qualificationReasons: 'Why not qualified: missing skills, or experience below the minimum.',
          qualificationComputedAt: 'When qualification was checked.',
          rejectionReason: 'Reason picked when rejecting.',
          withdrawalReason: 'Reason picked when the student withdrew.',
          withdrawalNote: 'Student\'s note when withdrawing.',
          reapplyGrantId: 'Reapply permission used for this application, if any.',
          matchScore: 'Match score 0–100 (ai_match_score feature). Empty until calculated.',
          matchBreakdown: 'Parts that make up the match score.',
          appliedAt: 'When the student applied.',
          closedAt: 'When the application reached HIRED, REJECTED or WITHDRAWN.',
        },
      },
      application_stage_history: {
        summary: 'Every stage change of every application: the timeline the student and recruiter see.',
        cols: {
          applicationId: 'The application.',
          fromStage: 'Stage before. Empty for the first entry.',
          toStage: 'Stage after.',
          actorUserId: 'Who made the change.',
          reasonCode: 'Rejection or withdrawal reason, if any.',
          messageToCandidate: 'Message shown to the student with this change.',
        },
      },
      application_notes: {
        summary: 'Private recruiter notes on an application. Only active members of the company can see them.',
        cols: {
          applicationId: 'The application.',
          authorUserId: 'Who wrote the note.',
          body: 'Note text.',
        },
      },
      talent_profile_views: {
        summary: 'Each time a recruiter opens a student\'s talent profile. Used for the daily view limit per company and to spot scraping.',
        cols: {
          viewerUserId: 'Recruiter who viewed.',
          studentUserId: 'Student viewed.',
        },
      },
    },
  },
  {
    id: 'messaging',
    title: 'Notifications and email',
    intro: 'In-app notifications, email settings, the email queue, and messages between companies and HiLabs.',
    tables: {
      notifications: {
        summary: 'In-app notifications (the bell icon).',
        cols: {
          type: 'Event type, e.g. application_stage_changed.',
          title: 'Headline.',
          body: 'Text.',
          data: 'Extra data, including the link to open.',
          readAt: 'When the user read it. Empty means unread.',
        },
      },
      notification_preferences: {
        summary: 'Which events a user wants by email. In-app notifications are always on, and security emails ignore this setting.',
        cols: {
          type: 'Event type.',
          emailEnabled: 'Whether to send this event by email.',
        },
      },
      email_outbox: {
        summary: 'Queue of emails to send. Rows are written in the same transaction as the change that triggered them; a background worker sends them.',
        notes: [
          'Security emails (sign-up, reset, activation) are sent before other mail.',
          'A failed send is retried up to 8 times, waiting longer each time (2, 4, 8 … up to 60 minutes).',
          'A daily cap (EMAIL_DAILY_CAP) limits how many emails are sent per day.',
        ],
        cols: {
          toEmail: 'Recipient.',
          userId: 'Recipient account, if any.',
          category: 'SECURITY or NOTIFICATION.',
          template: 'Which email template to use, e.g. student_registration.',
          payload: 'Values for the template, such as names and links.',
          status: 'PENDING, SENDING, SENT or FAILED.',
          attempts: 'Send attempts so far.',
          nextAttemptAt: 'When to try next.',
          lastError: 'Last error from the email provider.',
          providerMessageId: 'Message ID from Resend.',
          sentOn: 'Date sent, used to count against the daily cap.',
          sentAt: 'When it was sent.',
        },
      },
      support_messages: {
        summary: 'In-app message thread between a company and HiLabs (support_messages feature).',
        cols: {
          authorUserId: 'Who wrote the message.',
          fromHilabs: 'True when written by HiLabs staff.',
          body: 'Message text.',
        },
      },
    },
  },
  {
    id: 'platform',
    title: 'Platform and administration',
    intro: 'Settings, feature switches, the audit trail and technical tables the API uses.',
    tables: {
      platform_settings: {
        summary: 'Platform-wide settings, changed by HiLabs Admin under Admin → Settings. The table always has exactly one row.',
        notes: ['Every value has an allowed range, checked by the database as well as the API.'],
        cols: {
          id: 'Always 1.',
          hrInvitationTtlDays: 'Days a recruiter invitation link works (1–30).',
          companyInvitationTtlDays: 'Days a company registration link works (1–60).',
          applyCompletionThreshold: 'Profile completion % a student needs to apply (0–100).',
          talentSearchCompletionThreshold: 'Profile completion % needed to appear in talent search. Must be at least the apply threshold.',
          maxApplicationsPerStudentPerDay: 'Applications a student may send per day (1–200).',
          talentProfileViewsPerCompanyPerDay: 'Talent profiles a company may open per day (10–5000).',
          idleSessionTimeoutMinutes: 'Minutes of inactivity before sign-out (15–120).',
          reapplyCooldownDays: 'Days a student must wait to reapply to the same job after withdrawing (0–365).',
          updatedBy: 'Who last changed the settings.',
        },
      },
      feature_flags: {
        summary: 'On/off switches for optional features. A switched-off feature answers 404. Changes take up to 15 seconds to apply.',
        notes: ['invite_to_apply and bulk_stage_moves start on; resume_parsing, ai_match_score and support_messages start off.'],
        cols: {
          key: 'Feature name, e.g. resume_parsing.',
          enabled: 'Whether it is on.',
          description: 'What the feature does.',
          updatedBy: 'Who last switched it.',
        },
      },
      search_filters: {
        summary: 'Option lists shown in search screens (locations, featured skills, salary bands), managed by HiLabs Admin.',
        cols: {
          key: 'Always "default".',
          config: 'The lists: locations, featured skill IDs and salary bands.',
          updatedBy: 'Who last changed them.',
        },
      },
      audit_logs: {
        summary: 'Permanent record of important changes: who did what, when, and the values before and after. Written by database triggers and by the API.',
        notes: ['Rows are never edited. The test-data cleanup script deliberately keeps them.'],
        cols: {
          id: 'Running number.',
          actorUserId: 'Who made the change. Empty for system actions.',
          actorRole: 'Their role at the time.',
          action: 'What happened, e.g. company.approve or UPDATE.',
          targetType: 'Kind of record changed, e.g. companies.',
          targetId: 'ID of the record changed.',
          companyId: 'Company involved, so HiLabs HR sees the log for their companies.',
          before: 'Values before the change.',
          after: 'Values after the change.',
          reason: 'Reason given, if any.',
          requestId: 'API request ID, to match with server logs.',
          ip: 'IP address of the request.',
        },
      },
      idempotency_keys: {
        summary: 'Stops the same request being processed twice (for example a double-clicked Apply). The first response is stored for 24 hours and replayed if the request repeats.',
        cols: {
          scope: 'User + endpoint the key belongs to.',
          key: 'The Idempotency-Key header value sent by the browser.',
          requestHash: 'Hash of the request body. The same key with a different body is refused.',
          state: 'IN_PROGRESS or COMPLETED.',
          responseStatus: 'HTTP status of the first response.',
          responseBody: 'Body of the first response.',
          expiresAt: 'When the record is deleted.',
        },
      },
    },
  },
];

// ───────────── read the schema ─────────────

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const tables = new Map<string, PgTable>();
for (const value of Object.values(schema)) {
  if (is(value, PgTable)) tables.set(getTableConfig(value).name, value);
}

const documented = new Set(GROUPS.flatMap((g) => Object.keys(g.tables)));
const missing = [...tables.keys()].filter((t) => !documented.has(t));
const extra = [...documented].filter((t) => !tables.has(t));
if (missing.length || extra.length) {
  throw new Error(`Schema and docs differ. Undocumented: ${missing.join(', ') || '-'}; unknown: ${extra.join(', ') || '-'}`);
}

function defaultText(col: PgColumn): string {
  if (!col.hasDefault) return '';
  const d = col.default as unknown;
  if (d === undefined) return col.defaultFn ? '(generated)' : '';
  if (is(d, SQL)) {
    const text = d.queryChunks
      .map((c) => (typeof c === 'object' && c && 'value' in c ? (c as { value: string[] }).value.join('') : ''))
      .join('');
    if (text === 'gen_random_uuid()') return 'random UUID';
    if (text === 'now()') return 'now';
    if (/^'\{\}'/.test(text)) return 'empty list';
    return text;
  }
  if (Array.isArray(d)) return d.length ? JSON.stringify(d) : 'empty list';
  if (typeof d === 'object') return JSON.stringify(d).replace(/,/g, ', ');
  return String(d);
}

const tableUrl = (name: string) => `#t-${name}`;

type Row = { name: string; type: string; enumName?: string; required: boolean; def: string; keys: string[]; desc: string };

const referencedBy = new Map<string, Set<string>>();
const enumsUsed = new Map<string, string[]>();

function describe(name: string, doc: TableDoc) {
  const cfg = getTableConfig(tables.get(name)!);
  const fkByCol = new Map<string, string>();
  for (const fk of cfg.foreignKeys) {
    const ref = fk.reference();
    const target = getTableConfig(ref.foreignTable).name;
    ref.columns.forEach((c) => fkByCol.set(c.name, target));
    if (target !== name) (referencedBy.get(target) ?? referencedBy.set(target, new Set()).get(target)!).add(name);
  }
  const pkCols = new Set(cfg.primaryKeys.flatMap((pk) => pk.columns.map((c) => c.name)));
  const uniqueSingles = new Set(
    cfg.indexes
      .filter((i) => i.config.unique && i.config.columns.length === 1 && !i.config.where)
      .map((i) => (i.config.columns[0] as PgColumn).name),
  );

  const rows: Row[] = cfg.columns.map((col) => {
    const keys: string[] = [];
    if (col.primary || pkCols.has(col.name)) keys.push('PK');
    if (fkByCol.has(col.name)) keys.push(`FK:${fkByCol.get(col.name)}`);
    if (col.isUnique || uniqueSingles.has(col.name)) keys.push('UNIQUE');
    const enumValues = (col as PgColumn & { enum?: { enumName: string; enumValues: string[] } }).enum;
    const sqlType = col.getSQLType();
    if (enumValues) enumsUsed.set(enumValues.enumName, enumValues.enumValues);
    const desc = doc.cols?.[col.name] ?? COMMON[col.name] ?? '';
    return {
      name: snake(col.name),
      type: sqlType,
      enumName: enumValues?.enumName,
      required: col.notNull,
      def: defaultText(col),
      keys,
      desc,
    };
  });

  const undocumented = rows.filter((r) => !r.desc).map((r) => r.name);
  if (undocumented.length) throw new Error(`${name}: no description for ${undocumented.join(', ')}`);

  const rules: string[] = [];
  if (cfg.primaryKeys.length) rules.push(`Primary key: ${cfg.primaryKeys[0].columns.map((c) => snake(c.name)).join(' + ')} (one row per combination).`);
  for (const i of cfg.indexes.filter((i) => i.config.unique && (i.config.columns.length > 1 || i.config.where))) {
    const cols = i.config.columns.map((c) => snake((c as PgColumn).name)).join(' + ');
    rules.push(`Unique: ${cols}${i.config.where ? ' (while still open)' : ''}.`);
  }
  return { cfg, rows, rules };
}

// ───────────── render ─────────────

function keyBadges(keys: string[]): string {
  return keys
    .map((k) =>
      k.startsWith('FK:')
        ? `<a class="key fk" href="${tableUrl(k.slice(3))}" title="Links to ${k.slice(3)}">→ ${k.slice(3)}</a>`
        : `<span class="key ${k.toLowerCase()}">${k}</span>`,
    )
    .join(' ');
}

let totalCols = 0;
const sections = GROUPS.map((g, gi) => {
  const tableHtml = Object.entries(g.tables)
    .map(([name, doc]) => {
      const { rows, rules } = describe(name, doc);
      totalCols += rows.length;
      const notes = [...(doc.notes ?? []), ...rules];
      return `
<section class="table" id="t-${name}">
  <header>
    <h3><code>${name}</code></h3>
    <span class="count">${rows.length} fields</span>
  </header>
  <p class="summary">${esc(doc.summary)}</p>
  ${notes.length ? `<ul class="notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
  <div class="scroll"><table>
    <thead><tr><th>Field</th><th>Type</th><th>Required</th><th>Default</th><th>Description</th></tr></thead>
    <tbody>${rows
      .map(
        (r) => `<tr>
      <td class="field"><code>${r.name}</code>${r.keys.length ? `<div class="keys">${keyBadges(r.keys)}</div>` : ''}</td>
      <td class="type">${r.enumName ? `<a href="#e-${r.enumName}">${esc(r.type)}</a>` : esc(r.type)}</td>
      <td class="req">${r.required ? 'Yes' : '<span class="muted">No</span>'}</td>
      <td class="def">${r.def ? `<code>${esc(r.def)}</code>` : ''}</td>
      <td class="desc">${esc(r.desc)}</td>
    </tr>`,
      )
      .join('')}</tbody>
  </table></div>
  <p class="refs" data-refs="${name}"></p>
</section>`;
    })
    .join('');
  return `
<section class="group" id="g-${g.id}">
  <div class="group-head"><span class="num">${String(gi + 1).padStart(2, '0')}</span><div><h2>${g.title}</h2><p>${esc(g.intro)}</p></div></div>
  ${tableHtml}
</section>`;
}).join('');

// "Used by" lines need every table described first.
let body = sections;
for (const name of tables.keys()) {
  const users = [...(referencedBy.get(name) ?? [])].sort();
  const html = users.length ? `Linked from: ${users.map((u) => `<a href="${tableUrl(u)}"><code>${u}</code></a>`).join(', ')}` : '';
  body = body.replace(`<p class="refs" data-refs="${name}"></p>`, html ? `<p class="refs">${html}</p>` : '');
}

const toc = GROUPS.map(
  (g) => `<li><a href="#g-${g.id}">${g.title}</a><ul>${Object.keys(g.tables)
    .map((t) => `<li><a href="${tableUrl(t)}"><code>${t}</code></a></li>`)
    .join('')}</ul></li>`,
).join('');

const overview = GROUPS.map(
  (g) => `<div class="ov"><h4><a href="#g-${g.id}">${g.title}</a></h4><p>${Object.keys(g.tables)
    .map((t) => `<a href="${tableUrl(t)}"><code>${t}</code></a>`)
    .join(' ')}</p></div>`,
).join('');

const enumHtml = [...enumsUsed.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([name, values]) => `<tr id="e-${name}"><td><code>${name}</code></td><td>${values.map((v) => `<span class="val">${v}</span>`).join(' ')}</td></tr>`)
  .join('');

const today = new Date().toISOString().slice(0, 10);

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HiLabs Careers Database Schema</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700;900&family=Roboto+Mono:wght@400;500&display=swap">
<style>
  /* Layout: fixed contents rail on the left, one long reference column on the right (HiLabs logo palette). */
  :root {
    --bg: #ffffff; --paper: #f6f7f9; --ink: #232323; --muted: #61666d; --line: #e2e5ea;
    --brand: #0074e5; --brand-soft: #e6f1fd; --pk: #8a5a00; --pk-soft: #fdf3dc;
    --sans: "Roboto", system-ui, "Segoe UI", sans-serif; --mono: "Roboto Mono", ui-monospace, Consolas, monospace;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #16181b; --paper: #1d2024; --ink: #e9ebee; --muted: #9aa1aa; --line: #2c3036;
      --brand: #4ea3ff; --brand-soft: #14273d; --pk: #f0c36a; --pk-soft: #2f2615; color-scheme: dark; }
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.55 var(--sans); }
  code { font-family: var(--mono); font-size: .92em; }
  a { color: var(--brand); text-decoration: none; }
  a:hover { text-decoration: underline; }
  .layout { display: grid; grid-template-columns: 260px minmax(0, 1fr); }
  nav.rail { position: sticky; top: 0; height: 100vh; overflow-y: auto; background: var(--ink); color: #fff; padding: 24px 18px 40px; }
  nav.rail .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; letter-spacing: .02em; margin-bottom: 22px; }
  nav.rail .brand i { width: 18px; height: 18px; background: var(--brand); clip-path: polygon(0 0, 100% 0, 100% 100%); }
  nav.rail ul { list-style: none; margin: 0; padding: 0; }
  nav.rail > ul > li { margin-bottom: 14px; }
  nav.rail > ul > li > a { color: #fff; font-weight: 500; font-size: 13px; }
  nav.rail li ul { margin-top: 4px; padding-left: 10px; border-left: 1px solid #3b3b3b; }
  nav.rail li ul a { color: #b9bdc3; font-size: 12px; line-height: 1.9; }
  nav.rail li ul a:hover { color: #fff; }
  main { padding: 48px max(16px, 4vw) 96px; max-width: 1180px; }
  .cover { position: relative; padding: 0 0 32px; border-bottom: 1px solid var(--line); margin-bottom: 36px; }
  .cover::after { content: ""; position: absolute; top: -48px; right: calc(-1 * max(16px, 4vw)); width: 96px; height: 96px; background: var(--brand); clip-path: polygon(0 0, 100% 0, 100% 100%); }
  .eyebrow { color: var(--brand); font-size: 12px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; }
  h1 { font-size: 40px; line-height: 1.1; font-weight: 900; margin: 8px 0 12px; text-wrap: balance; }
  .lead { color: var(--muted); font-size: 16px; max-width: 70ch; margin: 0; }
  .stats { display: flex; flex-wrap: wrap; gap: 28px; margin-top: 22px; }
  .stats div { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: .08em; }
  .stats b { display: block; font-size: 26px; color: var(--ink); letter-spacing: 0; font-variant-numeric: tabular-nums; }
  h2 { font-size: 24px; margin: 0 0 4px; }
  .howto { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin: 0 0 40px; }
  .howto div { background: var(--paper); padding: 16px 18px; border-radius: 2px; }
  .howto h4 { margin: 0 0 6px; font-size: 13px; }
  .howto p { margin: 0; color: var(--muted); font-size: 13px; }
  .overview { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); margin: 16px 0 56px; }
  .ov { background: var(--bg); padding: 16px 18px; }
  .ov h4 { margin: 0 0 8px; font-size: 14px; }
  .ov h4 a { color: var(--ink); }
  .ov p { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; }
  .group { margin-bottom: 64px; }
  .group-head { display: flex; gap: 16px; align-items: flex-start; padding-bottom: 14px; border-bottom: 2px solid var(--ink); margin-bottom: 8px; }
  .group-head .num { font-family: var(--mono); font-weight: 500; color: var(--brand); font-size: 14px; padding-top: 6px; }
  .group-head p { margin: 2px 0 0; color: var(--muted); max-width: 75ch; }
  .table { padding: 28px 0 8px; border-bottom: 1px solid var(--line); scroll-margin-top: 12px; }
  .table header { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .table h3 { margin: 0; font-size: 18px; }
  .table h3 code { font-size: 18px; font-weight: 500; }
  .count { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .summary { margin: 6px 0 8px; max-width: 80ch; }
  .notes { margin: 0 0 12px; padding: 10px 14px 10px 30px; background: var(--brand-soft); border-left: 3px solid var(--brand); font-size: 13px; }
  .notes li + li { margin-top: 3px; }
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); font-weight: 500; padding: 8px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  td { padding: 9px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
  tbody tr:nth-child(even) td { background: var(--paper); }
  td.field { white-space: nowrap; }
  td.field code { font-weight: 500; }
  td.type { font-family: var(--mono); font-size: 12px; color: var(--muted); white-space: nowrap; }
  td.req { white-space: nowrap; }
  td.def code { font-size: 11.5px; color: var(--muted); word-break: break-word; }
  td.desc { min-width: 260px; }
  .muted { color: var(--muted); }
  .keys { margin-top: 3px; display: flex; flex-wrap: wrap; gap: 4px; }
  .key { font: 500 10px/1 var(--mono); padding: 3px 5px; border-radius: 2px; letter-spacing: .02em; }
  .key.pk { background: var(--pk-soft); color: var(--pk); }
  .key.unique { background: var(--paper); color: var(--muted); border: 1px solid var(--line); }
  .key.fk { background: var(--brand-soft); color: var(--brand); }
  .refs { font-size: 12px; color: var(--muted); margin: 8px 0 12px; }
  .refs code { font-size: 11.5px; }
  #enums table td:first-child { white-space: nowrap; width: 1%; }
  .val { display: inline-block; font: 11.5px/1.4 var(--mono); background: var(--paper); border: 1px solid var(--line); padding: 1px 6px; margin: 2px 2px 2px 0; border-radius: 2px; }
  #enums tr:target td { background: var(--brand-soft); }
  footer { margin-top: 48px; color: var(--muted); font-size: 12px; }
  @media (max-width: 900px) {
    .layout { grid-template-columns: 1fr; }
    nav.rail { display: none; }
    .cover::after { display: none; }
    h1 { font-size: 30px; }
  }
  @media print {
    .layout { grid-template-columns: 1fr; }
    nav.rail, .cover::after { display: none; }
    main { padding: 0; max-width: none; }
    body { font-size: 11px; }
    .table { break-inside: auto; }
    .table header, .summary, .notes { break-after: avoid; }
    tr { break-inside: avoid; }
    .group { break-before: page; }
    a { color: inherit; }
  }
</style>
</head>
<body>
<div class="layout">
<nav class="rail" aria-label="Tables">
  <div class="brand"><i></i>HiLabs Careers</div>
  <ul>${toc}<li><a href="#enums">Value lists (enums)</a></li></ul>
</nav>
<main>
  <section class="cover">
    <div class="eyebrow">Database reference</div>
    <h1>HiLabs Careers database schema</h1>
    <p class="lead">Every table in the HiLabs Careers PostgreSQL database (hosted on Supabase), what it stores, and every field it contains. Generated from the backend's Drizzle schema, so it matches the code.</p>
    <div class="stats">
      <div><b>${tables.size}</b>tables</div>
      <div><b>${totalCols}</b>fields</div>
      <div><b>${enumsUsed.size}</b>value lists</div>
      <div><b>${GROUPS.length}</b>areas</div>
    </div>
  </section>

  <section>
    <h2>How to read this</h2>
    <div class="howto">
      <div><h4>Field names</h4><p>Shown as they are in the database (snake_case). The backend code uses the camelCase form, e.g. <code>created_at</code> is <code>createdAt</code>.</p></div>
      <div><h4>Keys</h4><p><span class="key pk">PK</span> primary key, <span class="key fk">→ table</span> links to a row in another table, <span class="key unique">UNIQUE</span> no two rows can share the value.</p></div>
      <div><h4>Types</h4><p><code>uuid</code> ID · <code>text</code> any text · <code>timestamp with time zone</code> date and time · <code>jsonb</code> structured data · <code>[]</code> a list. Blue types are fixed value lists, explained at the end.</p></div>
      <div><h4>Files and passwords</h4><p>Uploaded files are not in the database; the <code>files</code> table holds their details and storage path. Passwords and emailed tokens are stored only as hashes.</p></div>
    </div>
  </section>

  <section>
    <h2>Overview</h2>
    <div class="overview">${overview}</div>
  </section>

  ${body}

  <section class="group" id="enums">
    <div class="group-head"><span class="num">${String(GROUPS.length + 1).padStart(2, '0')}</span><div><h2>Value lists (enums)</h2><p>Fields with these types accept only the values listed.</p></div></div>
    <div class="scroll"><table><thead><tr><th>Type</th><th>Allowed values</th></tr></thead><tbody>${enumHtml}</tbody></table></div>
  </section>

  <footer>Generated ${today} from <code>backend/src/db/schema</code> by <code>npm run docs:schema</code>. Database rules (state machines, audit triggers, row-level security) are in <code>backend/src/db/migrations/0001_db_invariants.sql</code>.</footer>
</main>
</div>
</body>
</html>
`;

const out = join(__dirname, '..', '..', 'docs');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'database-schema.html'), html);
console.log(`docs/database-schema.html: ${tables.size} tables, ${totalCols} fields, ${enumsUsed.size} enums`);
