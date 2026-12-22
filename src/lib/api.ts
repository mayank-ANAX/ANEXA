let activeToken: string | null = null;

export function setAuthToken(token: string | null) {
  activeToken = token;
}

export function getAuthToken(): string | null {
  return activeToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD';
  const maxAttempts = isIdempotent ? 2 : 1;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiError('You appear to be offline. Check your internet connection and try again.', 0);
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch(`/api/v1${path}`, {
        ...options,
        headers,
        signal: options.signal || controller.signal,
      });
      const text = await response.text();
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!response.ok) {
        if (isIdempotent && attempt < maxAttempts && [502, 503, 504].includes(response.status)) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        const errMsg =
          json && typeof json === 'object' && 'error' in json && typeof (json as { error: unknown }).error === 'string'
            ? (json as { error: string }).error
            : `Request failed (${response.status})`;
        throw new ApiError(errMsg, response.status);
      }
      return json as T;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      lastError = new ApiError(
        isAbort
          ? 'The request timed out. Please try again.'
          : 'Unable to reach ANEXA right now. Please check your connection and retry.',
        0
      );
      if (isIdempotent && attempt < maxAttempts && !isAbort) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      throw lastError;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }
  throw lastError || new ApiError('Request failed.', 0);
}

export function formatINR(amount: number, showDecimals = false): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(value);
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  })} IST`;
}

export function roleLabel(role: string): string {
  const map: Record<string, string> = {
    super_admin: 'Platform Super Admin',
    org_owner: 'Organization Owner',
    org_admin: 'Organization Admin',
    organizer: 'Event Organizer',
    participant: 'Participant',
    team_leader: 'Team Leader',
    judge: 'Judge',
    mentor: 'Mentor',
    sponsor: 'Sponsor',
  };
  return map[role] || role;
}
