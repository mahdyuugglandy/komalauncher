export type UserRole = 'USER' | 'ADMIN';

export interface WebUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  createdAt: string;
  createdAtFa: string;
  provider?: 'appwrite' | 'github' | 'api';
}

export interface LauncherRelease {
  id: string;
  version: string;
  name: string;
  channel: 'stable' | 'beta';
  releaseDate: string;
  releaseDateFa: string;
  fileName: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  os: string;
  downloadUrl: string;
  sha256: string;
  mandatory: boolean;
  isLatest: boolean;
  changelog: string[];
}

export interface NewsArticle {
  id: string;
  slug: string;
  title: string;
  category: string;
  author: string;
  date: string;
  dateFa: string;
  readTime: string;
  imageUrl: string;
  summary: string;
  content: string[];
  pinned: boolean;
}

export interface SiteStatusConfig {
  online: boolean;
  maintenance: boolean;
  maintenanceMessage: string;
  estimatedReturn: string;
  latestVersion: string;
  minimumVersion: string;
}

export type WebsiteRoute =
  | { page: 'home' }
  | { page: 'download' }
  | { page: 'news' }
  | { page: 'news-detail'; id: string }
  | { page: 'auth'; mode?: 'login' | 'register' | 'forgot' }
  | { page: 'dashboard' }
  | { page: 'admin' };
