export type Role = 'USER' | 'ADMIN';

export type PublicUser = {
  id: string;
  email: string;
  role: Role;
  membershipExpiresAt: string | null;
};

export type Post = {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  videoUrl: string | null;
  createdAt: string;
};
