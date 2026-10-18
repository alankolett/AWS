export type ActiveTabType =
  | 'home'
  | 'events'
  | 'founder'
  | 'team'
  | 'builders'
  | 'learning'
  | 'pathgen'
  | 'blog'
  | 'opportunities'
  | 'announcements'
  | 'banner-gen'
  | 'builder-pass'
  | 'attendance'
  | 'certificates';

export interface BuilderMember {
  id: string;
  name: string;
  role: string;
  division: string;
  year: string;
  avatar: string;
  badges: string[];
  certs: string[];
  bio: string;
  github?: string;
  linkedin?: string;
  portfolio?: string;
  isLead?: boolean;
  featured?: boolean;
  builderId?: string;
}

export interface EventSession {
  id: string;
  title: string;
  type: string;
  eventDate: string;
  date?: string;
  time: string;
  location: string;
  speakerName: string;
  speakerRole: string;
  tags: string[];
  description: string;
  bannerGradient?: string;
  isPast?: boolean;
  meetupLink?: string;
  meetup_link?: string;
  thumbnailUrl?: string;
  thumbnail_url?: string;
  prerequisites?: string;
  bannerTemplates?: any[];
  banner_templates?: any[];
  post_event_photo_url?: string;
  post_event_text?: string;
  postEventPhotoUrl?: string;
  postEventText?: string;
  slidesUrl?: string;
  githubUrl?: string;
  recordingUrl?: string;
}

export interface AttendeeUser {
  id: string;
  email: string;
  full_name: string;
  college: string;
  prn?: string;
  is_sspu?: boolean;
  branch?: string;
  year?: string;
  builder_id: string;
  avatar_url?: string;
  qr_signature?: string;
  profile_completed?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: 'admin' | 'member';
  headline?: string;
  bio?: string;
  quote?: string;
  avatar_url?: string;
  team_section_id?: string;
  division?: string;
  is_lead?: boolean;
  needs_password_change?: boolean;
  created_at?: string;
  updated_at?: string;
  // Optional convenience fields for backwards compatibility
  college?: string;
  prn?: string;
  branch?: string;
  year?: string;
  builder_id?: string;
  qr_signature?: string;
}


export interface EventAttendanceRecord {
  id: string;
  event_id: string;
  user_id: string;
  prn: string;
  builder_id: string;
  student_name: string;
  college?: string;
  branch?: string;
  year?: string;
  scanned_by?: string;
  scanned_at: string;
  created_at?: string;
}

export interface LocalScanRecord {
  scanId: string;
  eventId: string;
  userId: string;
  prn: string;
  builderId: string;
  studentName: string;
  college?: string;
  branch?: string;
  year?: string;
  scannedAt: string;
  scannedBy: string;
  synced: boolean;
}

export interface AttendanceTokenPayload {
  uid: string;
  prn: string;
  bid: string;
  name: string;
  col: string;
  iat: number;
  sig: string;
}

