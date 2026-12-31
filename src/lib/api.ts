import { auth, signInWithGooglePopup } from './firebase';

export async function ensureSignedInForAction(): Promise<string> {
  if (!auth.currentUser) {
    const res = await signInWithGooglePopup();
    if (!res.ok || !auth.currentUser) {
      throw new Error(res.errorMessage || 'Please sign in with Google to save and run persisted analyses.');
    }
  }
  return auth.currentUser.getIdToken();
}

export async function apiRequest<T = any>(
  url: string,
  options: {
    method?: string;
    body?: any;
    isFormData?: boolean;
    requireAuth?: boolean;
  } = {}
): Promise<T> {
  const { method = 'GET', body, isFormData = false, requireAuth: needsAuth = true } = options;
  const headers: Record<string, string> = {};

  if (needsAuth) {
    const token = await ensureSignedInForAction();
    headers.Authorization = `Bearer ${token}`;
  } else if (auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }

  let payload: BodyInit | undefined;
  if (body !== undefined) {
    if (isFormData) {
      payload = body as FormData;
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }

  const resp = await fetch(url, { method, headers, body: payload });
  const text = await resp.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }

  if (!resp.ok) {
    const msg = json?.message || json?.error || `Request failed (HTTP ${resp.status})`;
    const error = new Error(msg) as Error & { status?: number; code?: string };
    error.status = resp.status;
    error.code = json?.error;
    throw error;
  }
  return json as T;
}
