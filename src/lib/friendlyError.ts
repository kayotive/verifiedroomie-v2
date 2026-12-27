// Turns the browser's raw network errors into a plain sentence people understand.
// "Failed to fetch" (Chrome), "Load failed" (Safari) and "NetworkError when attempting to fetch resource" (Firefox)
// all mean the same thing: the phone or browser never got an answer from the server.
export const NETWORK_MESSAGE = "We couldn't reach the server. Check your internet and try again.";

const NETWORK_ERROR = /failed to fetch|networkerror|network request failed|load failed|fetch failed/i;

export function friendlyError(message: unknown, fallback = "Something went wrong. Please try again."): string {
  const text = typeof message === "string" ? message.trim() : "";
  if (!text) return fallback;
  return NETWORK_ERROR.test(text) ? NETWORK_MESSAGE : text;
}
