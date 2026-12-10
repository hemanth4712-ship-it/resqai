const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api/v1";
let accessToken = localStorage.getItem("resq_token");

export function setAccessToken(token: string | null) {
  accessToken = token;
  if (token) localStorage.setItem("resq_token", token);
  else localStorage.removeItem("resq_token");
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      // Keep the HTTP status message when the server does not return JSON.
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function post<T>(path: string, data?: unknown) {
  return api<T>(path, { method: "POST", ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
}
