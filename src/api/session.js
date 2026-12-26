// Which account a token belongs to. One that cannot be read stands for itself.
function owner(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).id ?? token;
  } catch {
    return token;
  }
}

/**
 * True when the session that the `sent` token came from is over: since it was
 * read, the person signed out or someone else signed in. A newer token for the
 * same account is the same session.
 */
export function sessionEnded(storageKey, sent) {
  const current = localStorage.getItem(storageKey);
  if (!sent || current === sent) return false;
  return !current || owner(current) !== owner(sent);
}

/** The access token a failed request was actually sent with. */
export const sentAccessToken = (request) => request?.headers?.Authorization?.replace('Bearer ', '');
