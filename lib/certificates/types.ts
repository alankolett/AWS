export type WorkflowStep = 'template' | 'roster' | 'design' | 'export';

export type RosterSource = 'postgres' | 'xlsx' | 'csv';

export type TemplateMimeType = 'image/png' | 'image/jpeg';

export interface TemplateAsset {
  file: File;
  objectUrl: string;
  fileName: string;
  mimeType: TemplateMimeType;
  width: number;
  height: number;
  size: number;
}

export interface ColumnOption {
  index: number;
  label: string;
  populatedRows: number;
}

export interface RosterSheet {
  name: string;
  headers: ColumnOption[];
  rows: ReadonlyArray<ReadonlyArray<unknown>>;
  headerRowIndex: number;
}

export interface CertificateParticipant {
  rowNumber: number;
  name: string;
  prn?: string;
  builderId?: string;
  branch?: string;
  year?: string;
  college?: string;
  source: RosterSource;
}

export interface PostgresAttendeeRow {
  id: string;
  student_name: string;
  prn: string | null;
  builder_id: string | null;
  branch: string | null;
  year: string | null;
  college: string | null;
  scanned_at?: string | null;
}

export interface EventOption {
  id: string;
  title: string;
  event_date: string;
  type: string;
  is_past: boolean;
  attendanceCount: number;
}

export interface RosterData {
  source: RosterSource;
  sourceLabel: string;
  eventId?: string;
  eventTitle?: string;
  fileName?: string;
  fileSize?: number;
  sheets?: RosterSheet[];
  activeSheetIndex: number;
  activeColumnIndex: number | null;
  names: string[];
  participants: CertificateParticipant[];
  skippedRows: number;
}

export type CertificateFont =
  | 'Cinzel'
  | 'Libre Baskerville'
  | 'Great Vibes'
  | 'Montserrat Variable'
  | 'Alex Brush'
  | 'Bebas Neue'
  | 'Marcellus'
  | 'Sacramento'
  | 'Caveat Variable'
  | 'Unbounded Variable';

export type TextAlignment = 'left' | 'center' | 'right';

export interface NameStyle {
  x: number;
  y: number;
  fontFamily: CertificateFont;
  fontSize: number;
  color: string;
  fontWeight: 400 | 600 | 700;
  maxWidth: number;
  alignment: TextAlignment;
}

export interface TextLayer extends NameStyle {
  id: string;
  label: string;
  content: string;
  kind: 'participant' | 'static';
  visible: boolean;
}

export type ExportFormat = 'pdf-zip' | 'png-zip' | 'combined-pdf';

export interface GeneratedBatch {
  blob: Blob;
  fileName: string;
  format: ExportFormat;
  count: number;
}

export interface GenerationProgress {
  completed: number;
  total: number;
  attendee: string;
}
