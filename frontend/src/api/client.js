// One axios instance for the whole app. The login cookie is sent automatically.
import axios from 'axios';

export const api = axios.create({ baseURL: '/api', withCredentials: true });

// When the session expires, AuthContext registers a handler that logs the user out.
let unauthorizedHandler = null;
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    if (error.response?.status === 401 && !url.startsWith('/auth/') && unauthorizedHandler) {
      unauthorizedHandler();
    }
    return Promise.reject(error);
  }
);

/** Human-readable message from an API error. */
export function errorMessage(error) {
  return error?.response?.data?.error || error?.message || 'Something went wrong';
}
