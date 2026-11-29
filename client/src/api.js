let authToken = sessionStorage.getItem('token') || '';
let unlockToken = '';

export const setToken = token => {
  authToken = token;
  sessionStorage.setItem('token', token);
};
export const setUnlock = token => { unlockToken = token || ''; };
export const clearUnlock = () => { unlockToken = ''; };

export async function api(url, options = {}) {
  const response = await fetch('/api' + url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(unlockToken ? { 'X-Unlock': unlockToken } : {}),
      ...options.headers
    }
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Request failed');
  return data;
}
