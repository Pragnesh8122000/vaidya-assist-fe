import axios from 'axios';
import { sentAccessToken, sessionEnded } from './session';

const AGENT_API_URL = import.meta.env.VITE_AGENT_API_URL || 'http://localhost:4000/api';

const agentApi = axios.create({
  baseURL: AGENT_API_URL,
  headers: { 'Content-Type': 'application/json' },
});

// Request interceptor - add auth token
agentApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => Promise.reject(error));

// Response interceptor - handle token expiry the same way as the main API
agentApi.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // A late answer to a request from an earlier session says nothing about this one.
    if (error.response?.status === 401 && sessionEnded('token', sentAccessToken(originalRequest))) {
      return Promise.reject(error);
    }

    if (
      error.response?.status === 401 &&
      error.response?.data?.code === 'TOKEN_EXPIRED' &&
      !originalRequest._retry
    ) {
      originalRequest._retry = true;
      const refreshToken = localStorage.getItem('refreshToken');
      try {
        const { data } = await axios.post(
          `${import.meta.env.VITE_API_URL || 'https://vaidya-assist-be.onrender.com/api'}/auth/refresh-token`,
          { refreshToken }
        );
        // Signed out, or someone else signed in, while this was on its way.
        if (sessionEnded('refreshToken', refreshToken)) return Promise.reject(error);
        localStorage.setItem('token', data.data.token);
        localStorage.setItem('refreshToken', data.data.refreshToken);
        originalRequest.headers.Authorization = `Bearer ${data.data.token}`;
        return agentApi(originalRequest);
      } catch (err) {
        // A changed token means another refresh or session has taken over.
        if (localStorage.getItem('refreshToken') === refreshToken) {
          localStorage.clear();
          window.location.href = '/login';
        }
        return Promise.reject(err);
      }
    }
    return Promise.reject(error);
  }
);

/**
 * Send a message to the Vaidya Assist agent.
 *
 * @param {string} message - the user's current message
 * @param {Array<{role: 'user'|'assistant', content: string}>} [history] - conversation history
 * @param {object|null} [conversationState] - server-side slot-fill state, if any
 * @returns {Promise<{content: string, toolCalled: boolean, toolName?: string, isEmergency?: boolean, conversationState?: object|null}>}
 */
export async function sendAgentMessage(message, history = [], conversationState = null) {
  const payload = { message, history };
  if (conversationState) payload.conversationState = conversationState;
  const { data } = await agentApi.post('/agent/message', payload);
  return data.data;
}

export default agentApi;
