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

  const buildHeaders = async (forceRefresh: boolean): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    if (needsAuth) {
      await ensureSignedInForAction();
      headers.Authorization = `Bearer ${await auth.currentUser!.getIdToken(forceRefresh)}`;
    } else if (auth.currentUser) {
      headers.Authorization = `Bearer ${await auth.currentUser.getIdToken(forceRefresh)}`;
    }
    if (body !== undefined && !isFormData) headers['Content-Type'] = 'application/json';
    return headers;
  };

  let payload: BodyInit | undefined;
  if (body !== undefined) {
    payload = isFormData ? (body as FormData) : JSON.stringify(body);
  }

  let resp = await fetch(url, { method, headers: await buildHeaders(false), body: payload });
  // Stale/expired cached ID token: force-refresh once and retry before surfacing an error.
  if (resp.status === 401 && auth.currentUser) {
    resp = await fetch(url, { method, headers: await buildHeaders(true), body: payload });
  }

  const text = await resp.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }

  if (!resp.ok) {
    let msg = json?.message || json?.error || `Request failed (HTTP ${resp.status})`;
    if (resp.status === 401) {
      msg = '登录状态已失效或尚未登录，请重新使用 Google 登录后再试（聚光灯演练可在未登录状态下以免登录沙盒模式运行）。';
    }
    const error = new Error(msg) as Error & { status?: number; code?: string };
    error.status = resp.status;
    error.code = json?.error;
    throw error;
  }
  return json as T;
}
