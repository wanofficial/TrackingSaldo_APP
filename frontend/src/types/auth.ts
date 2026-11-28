export interface AdminIdentity {
  id: string;
  email: string;
}

export interface LoginResult extends AdminIdentity {
  expiresAt: string;
}
