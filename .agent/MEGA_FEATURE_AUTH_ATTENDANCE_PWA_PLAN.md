# Mega Feature Action Plan: Public Auth, Cryptographic Attendance PWA, & Verified Banner Studio

> **Specification & Implementation Roadmap**  
> **Target System:** AWS SBG @ SSPU (`alankolett/AWS`)  
> **Document Location:** `.agent/MEGA_FEATURE_AUTH_ATTENDANCE_PWA_PLAN.md`  
> **Status:** Ready for Execution  

---

## 1. Executive Architecture & System Context

This plan outlines the architecture and execution phases for the **Public Authentication, Cryptographic Attendance PWA, and Verified Attendee Banner System** for the AWS Student Builder Group at Symbiosis Skills and Professional University (SSPU).

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                   CLIENT TIERS                                         │
├──────────────────────────────────────┬─────────────────────────────────────────────────┤
│           Public Users & Attendees   │           Chapter Team Members & Admins         │
│  - `/auth` (Sign In / Register)      │  - `/ops/auth` (Team & Admin Portal)            │
│  - `/profile` (Profile & QR Pass)    │  - `/ops/scanner` (Offline-first PWA Scanner)   │
│  - `/event/[id]` (Locked Banner)     │  - `/ops/console/users` (User Directory/Editor) │
│  - TopHeader (Dynamic Avatar Pill)   │  - Attendance CSV Export                        │
└──────────────────┬───────────────────┴────────────────────────┬────────────────────────┘
                   │                                            │
                   ▼                                            ▼
┌──────────────────────────────────────┐     ┌───────────────────────────────────────────┐
│       NEXT.JS APPLICATION LAYER      │     │            PWA SCANNER ENGINE             │
│  - Server Actions & Edge Middleware  │     │  - HTML5 QR Camera Decoder                │
│  - Asymmetric Digital Signer         │     │  - Offline IndexedDB Local Store          │
│  - Client-side 400×400 WebP Resizer  │     │  - Cross-event Local Record Cleanup Alert │
│  - Dynamic QR Generator Component    │     │  - Asymmetric Signature Offline Verifier  │
└──────────────────┬───────────────────┘     │  - Deduplicated Batch Cloud Sync          │
                   │                         └──────────────────┬────────────────────────┘
                   │                                            │
                   ▼                                            ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              SUPABASE DATA & STORAGE LAYER                             │
│  - `auth.users` & `public.profiles` (Extended with PRN, College, Year, Branch, QR data) │
│  - `public.event_attendance` (Unique event_id + user_id / prn constraint)              │
│  - `storage.buckets` (`avatars` with client-optimized 1:1 square profile photos)        │
│  - RLS Policies (Admins full access, Attendees read-only self data)                    │
└────────────────────────────────────────────────────────────────────────────────────────┘
```
PS: For the QR code scanning logic: You can use 3-rd party scanner providers which increase scanning accuracy if possible
---

## 2. Core Functional Specifications

### 2.1 Public Authentication & Registration (`/auth`)
* **Dedicated Route:** Separate `/auth` route for students and attendees, leaving `/ops/auth` strictly for Chapter Executives and Admins.
* **TopHeader Navbar Behavior:**
  * **Guest User:** Displays an eye-catching, high-contrast AWS Builder `"Sign In"` button.
  * **Authenticated User:** Replaces `"Sign In"` with a sleek user pill displaying their 1:1 circular profile photo and name. Clicking opens a menu with **"My Profile"** and **"Sign Out"**.
* **Registration Form Requirements:**
  1. **Full Name:** Text string (2–60 chars).
  2. **Email & Password:** Standard credentials for Supabase Auth.
  3. **College:** Selection between:
     * `Symbiosis Skills and Professional University` (SSPU)
     * `Other` (with custom college name text field).
  4. **PRN (Permanent Registration Number):**
     * **If SSPU:** Strictly validated 10-digit number (`^\d{10}$`).
     * **Helper Alert:** *"Please enter your 10-digit SSPU PRN accurately so that your workshop attendance and academic credits are marked appropriately."*
     * **If Other:** Optional / N/A.
  5. **Year & Branch:**
     * Year: 1st Year / 2nd Year / 3rd Year / 4th Year.
     * Branch: B.Tech Computer Science & IT, AI & Data Science, Cyber Security, etc.
  6. **AWS Builder ID:**
     * Mandatory for all accounts.
     * Validated against official AWS Builder ID conventions: lowercase alphanumeric, dashes, and underscores; min 3 chars, max 32 chars (`^[a-z0-9][a-z0-9-_]{2,31}$`).
     * Checked for global uniqueness in `profiles.builder_id`.
  7. **Profile Photo Resizing & Storage Optimization:**
     * **Calculation:** Raw mobile camera photos are 5–15MB (4000×3000px). For 300+ students, raw uploads would consume 3–5GB and introduce massive UI latency.
     * **Optimization Strategy:** Prior to upload, an in-browser HTML5 Canvas automatically crops to a **1:1 square** and resizes the image to **400×400px at 85% WebP quality**.
     * **Result:** Each photo is only **25KB – 45KB**. 300 users = **~10MB total storage**; 1,000 users = **~35MB**.
     * Uploaded to Supabase `avatars` bucket with public CDN caching.

---

### 2.2 Student Profile & Cryptographic Dynamic QR Code (`/profile`)
* **Locked Profile Warning:**
  * Prominent banner: *"Notice: Institutional account details (Name, College, PRN, and AWS Builder ID) are cryptographically bound to your digital credentials and cannot be edited after creation. Contact Chapter Leadership for administrative corrections."*
* **Dynamic QR Code Engine:**
  * **Zero Storage Footprint:** QR codes are **never** stored as static images in Supabase Storage.
  * **On-the-Fly Generation:** The QR code is dynamically generated in the browser using SVG/Canvas (`qrcode.react`) based on a signed token.
  * **Loading Skeleton:** Displays a cybernetic loading pulse if the cryptographic key or session is initializing.
* **Cryptographic Signing (Asymmetric Public/Private Architecture):**
  * **Server Secret / Private Key (`ATTENDANCE_SIGNING_KEY`):** The server signs a canonical JSON payload containing:
    ```json
    {
      "uid": "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
      "prn": "2301010101",
      "bid": "alexcloud99",
      "col": "SSPU",
      "iat": 1792195200,
      "sig": "3a8f...9d2e"
    }
    ```
  * **PWA Verification:** The offline scanner uses the embedded **Public Verification Key** to verify the cryptographic signature locally without needing active internet access. Tampered or counterfeit QR codes fail instant verification.

---

### 2.3 Offline-First PWA Scanner & Attendance Engine (`/ops/scanner`)
* **PWA Capabilities:**
  * Web App Manifest (`manifest.json`) and Service Worker providing offline caching of the scanner interface, sounds, and cryptographic public keys.
  * Dedicated navbar access in the Ops Console.
* **Camera Scanner:**
  * High-speed video stream scanner with torch/camera toggle and haptic/sound confirmation on successful scan.
* **Offline IndexedDB Store:**
  * Scans are immediately written to an IndexedDB store: `aws_attendance_scans`.
  * Record format:
    ```ts
    interface LocalScanRecord {
      scanId: string;       // Client UUID
      eventId: string;      // Target event ID
      userId: string;       // User UUID
      prn: string;          // Student PRN
      builderId: string;    // AWS Builder ID
      studentName: string;  // Student full name
      scannedAt: string;    // ISO timestamp
      scannedBy: string;    // Member or admin email/ID
      synced: boolean;      // Sync state
    }
    ```
* **Cross-Event Safety Prompt:**
  * When a team member opens Event B, the scanner inspects IndexedDB for un-synced or existing records from Event A.
  * If found, an alert dialog prompts:
    > *"Warning: Local IndexedDB contains X records for [Event A]. Please sync or clear these records before recording attendance for [Event B]."*
* **Manual Cloud Sync & Deduplication:**
  * A clear **"Sync Scans to Cloud (X Pending)"** button pushes records to Supabase.
  * Supabase table `event_attendance` enforces a strict unique constraint on `(event_id, user_id)` and `(event_id, prn)`.
  * If multiple team members scan the same attendee, the database handles duplicate entries idempotently (ignoring duplicates or returning existing scan timestamp), guaranteeing that attendance is recorded **only once**.
* **Attendance CSV Export:**
  * In both the Admin Console and the Scanner, a one-click button exports a clean, RFC-4180 compliant CSV:
    `PRN, Full Name, College, Branch, Year, AWS Builder ID, Scanned At, Scanned By, Status`

---

### 2.4 Pre-Seeded Non-Editable Attendee Banner Studio (`/event/[eventId]`)
* **Strict Authentication Gate:**
  * Unauthenticated visitors are presented with a locked state:
    > *"Exclusive Attendee Studio: Please sign in with your AWS Builder Account to generate your personalized event attendance pass."*
* **Non-Editable Data Binding:**
  * For authenticated users, their **Full Name**, **AWS Builder ID**, and **1:1 Profile Photo** are pulled directly from their verified database profile.
  * Form inputs for Name and Builder ID are replaced with locked verified badges; the user cannot tamper with or customize these details.
  * Only event theme templates and layout styles can be toggled before exporting the 1080×1080 canvas graphic.

---

### 2.5 AWS Favicon
* Configure `app/icon.png` (and `app/favicon.ico`) with the official AWS logo asset so the browser tab features the recognizable AWS branding.

---

## 3. Database Schema Modifications

### Migration: `20261018000001_auth_attendance_pwa.sql`

```sql
-- 1. Extend profiles table with student academic credentials
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS college TEXT DEFAULT 'Symbiosis Skills and Professional University',
ADD COLUMN IF NOT EXISTS prn TEXT,
ADD COLUMN IF NOT EXISTS is_sspu BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS qr_signature TEXT,
ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN DEFAULT false;

-- Add index on builder_id and prn
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_builder_id ON public.profiles(builder_id) WHERE builder_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_prn ON public.profiles(prn) WHERE prn IS NOT NULL;

-- 2. Create Event Attendance Table
CREATE TABLE IF NOT EXISTS public.event_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    prn TEXT NOT NULL,
    builder_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    scanned_by UUID REFERENCES public.profiles(id),
    scanned_at TIMESTAMPTZ DEFAULT NOW(),
    device_info TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    -- Strict deduplication: A student can only be marked once per event
    CONSTRAINT uq_event_user UNIQUE (event_id, user_id),
    CONSTRAINT uq_event_prn UNIQUE (event_id, prn)
);

-- Enable RLS
ALTER TABLE public.event_attendance ENABLE ROW LEVEL SECURITY;

-- Policies for event_attendance
-- Public/Attendees can read their own attendance
CREATE POLICY "Users can view own attendance" ON public.event_attendance
    FOR SELECT USING (auth.uid() = user_id);

-- Team members & Admins can view all attendance
CREATE POLICY "Admins and Members can view all attendance" ON public.event_attendance
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('admin'::public.user_role, 'member'::public.user_role)
        )
    );

-- Team members & Admins can insert attendance scans
CREATE POLICY "Admins and Members can record attendance" ON public.event_attendance
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('admin'::public.user_role, 'member'::public.user_role)
        )
    );

-- Admins can delete or manage attendance
CREATE POLICY "Admins have full control over attendance" ON public.event_attendance
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role = 'admin'::public.user_role
        )
    );
```

---

## 4. Step-by-Step Implementation Roadmap

```
PHASE 1: Database Schema & Migrations
  ├── [1.1] Create SQL migration for profiles extension & event_attendance table
  ├── [1.2] Apply schema to Supabase and verify indexes and RLS policies
  └── [1.3] Update TypeScript definitions in lib/types.ts

PHASE 2: Client-side Image Optimization & Cryptographic Utilities
  ├── [2.1] Implement lib/imageResize.ts (400x400 WebP square resizer)
  ├── [2.2] Implement lib/cryptoToken.ts (Asymmetric signing & public verification token)
  └── [2.3] Update favicon in app/layout.tsx using AWS logo

PHASE 3: Public Auth & Registration Route (/auth)
  ├── [3.1] Build app/auth/page.tsx (Tabbed Login / Register)
  ├── [3.2] Implement registration form with PRN validation & AWS Builder ID regex
  ├── [3.3] Integrate 1:1 image resizer & Supabase storage upload
  └── [3.4] Create server action app/actions/userAuth.ts for registration & token issuance

PHASE 4: TopHeader Navigation & Profile View
  ├── [4.1] Update TopHeader.tsx with dynamic "Sign In" vs Authenticated Avatar Pill
  ├── [4.2] Build app/profile/page.tsx with locked data alert
  └── [4.3] Implement real-time Dynamic QR Code component with loading state

PHASE 5: Offline-First PWA Scanner & Attendance Engine
  ├── [5.1] Create PWA Web Manifest (public/manifest.json) & service worker registration
  ├── [5.2] Build app/ops/scanner/page.tsx (Camera QR Scanner with HTML5 QR)
  ├── [5.3] Implement lib/indexedDbAttendance.ts (Local scans, cross-event check & prompt)
  ├── [5.4] Implement Sync Server Action with duplicate protection
  └── [5.5] Add CSV Export utility (RFC-4180 formatted attendance sheet)

PHASE 6: Event Banner Studio Lock & Integration
  ├── [6.1] Update components/features/BannerGenerator.tsx to bind user profile data
  ├── [6.2] Enforce read-only locks on Name, Builder ID, and Profile Avatar
  └── [6.3] Update app/event/[eventId]/page.tsx to require authentication for studio access

PHASE 7: Admin Console User Directory
  ├── [7.1] Create app/ops/console/users/page.tsx (View, search, filter, edit users)
  └── [7.2] Integrate Attendance Overview per event with CSV download button
```

---

## 5. Verification & Testing Checklist

| Test Case | Expected Result | Verification Method |
| :--- | :--- | :--- |
| **SSPU PRN Validation** | Non-10-digit input triggers inline warning; 10 digits pass | Unit test & manual form entry |
| **AWS Builder ID Regex** | Rejects uppercase, symbols, or <3 chars; enforces uniqueness | Form validation & Supabase check |
| **Profile Photo Compression** | A 10MB raw photo is resized to ~35KB 400×400 WebP before upload | Inspect network payload in devtools |
| **Offline Scanner Scan** | Scans QR, verifies signature offline, stores in IndexedDB | Test in browser offline mode |
| **Cross-Event Safety Alert** | Switching from Event A to Event B with un-synced scans triggers cleanup prompt | IndexedDB event check simulation |
| **Attendance Deduplication** | 2 members scanning same student produces exactly 1 cloud record | Batch sync test with duplicate UUIDs |
| **Banner Studio Gate** | Guest sees login prompt; logged-in user sees locked pre-seeded data | Test `/event/[id]` as guest & user |
| **Favicon Verification** | AWS logo appears as tab icon | Browser tab favicon inspection |
