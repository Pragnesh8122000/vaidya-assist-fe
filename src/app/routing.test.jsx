import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import store from './store';
import api from '../api/axios';
import { getMe, logout, exitGuestMode, enterGuestMode } from '../features/authSlice';

// The route guards, tested on the real App. Only the edges are replaced: the
// network, the socket, Google, and the page bodies (each renders its name).

vi.mock('@react-oauth/google', () => ({
  GoogleLogin: () => <button type="button">Google SSO</button>,
  GoogleOAuthProvider: ({ children }) => <>{children}</>,
}));

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  },
  setActiveClinicId: vi.fn(),
  getActiveClinicId: vi.fn(),
}));

vi.mock('../socket/socket', () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn(),
  getSocket: vi.fn(() => null),
}));

vi.mock('../pages/Login', () => ({ default: () => <span>login-page</span> }));
vi.mock('../pages/Register', () => ({ default: () => <span>register-page</span> }));
vi.mock('../pages/Dashboard', () => ({ default: () => <span>dashboard-page</span> }));
vi.mock('../pages/DoctorDashboard', () => ({ default: () => <span>doctor-dashboard-page</span> }));
vi.mock('../pages/Appointments', () => ({ default: () => <span>appointments-page</span> }));
vi.mock('../pages/Patients', () => ({ default: () => <span>patients-page</span> }));
vi.mock('../pages/Doctors', () => ({ default: () => <span>doctors-page</span> }));
vi.mock('../pages/Reports', () => ({ default: () => <span>reports-page</span> }));
vi.mock('../pages/AgentChat', () => ({ default: () => <span>agent-page</span> }));
vi.mock('../pages/Assistants', () => ({ default: () => <span>assistants-page</span> }));
vi.mock('../pages/Roles', () => ({ default: () => <span>roles-page</span> }));
vi.mock('../pages/Templates', () => ({ default: () => <span>templates-page</span> }));
vi.mock('../pages/Settings', () => ({ default: () => <span>settings-page</span> }));

const userWith = (role) => ({ _id: 'u1', name: 'Test User', role: { slug: role } });

/** Opens the app at `path`, signed in with `role`, or signed out without one. */
function open(path, role) {
  if (role) {
    api.get.mockImplementation(async (url) => ({
      data: { data: url === '/auth/me' ? userWith(role) : [], unreadCount: 0 },
    }));
    store.dispatch({ type: getMe.fulfilled.type, payload: userWith(role) });
  }
  window.history.pushState({}, '', path);
  render(<App />);
}

const shows = (text) => waitFor(() => expect(screen.getByText(text)).toBeInTheDocument());

describe('App routing', () => {
  beforeEach(() => {
    store.dispatch(exitGuestMode());
    store.dispatch(logout());
    vi.clearAllMocks();
    api.get.mockRejectedValue({ response: { status: 401 } });
  });

  it.each(['/', '/patients', '/assistants', '/settings'])('sends a signed-out visitor from %s to sign-in', async (path) => {
    open(path);

    await shows('login-page');
    expect(window.location.pathname).toBe('/login');
  });

  it.each(['/login', '/register'])('sends a signed-in user from %s home', async (path) => {
    open(path, 'doctor');

    await shows('doctor-dashboard-page');
    expect(window.location.pathname).toBe('/');
  });

  it.each([
    ['doctor', 'doctor-dashboard-page'],
    ['assistant', 'dashboard-page'],
    ['receptionist', 'dashboard-page'],
  ])('gives a %s their own home page', async (role, page) => {
    open('/', role);

    await shows(page);
  });

  it.each([
    ['/assistants', 'doctor', 'assistants-page'],
    ['/roles', 'doctor', 'roles-page'],
    ['/templates', 'doctor', 'templates-page'],
    ['/doctors', 'assistant', 'doctors-page'],
    ['/reports', 'assistant', 'reports-page'],
    ['/agent', 'assistant', 'agent-page'],
    ['/patients', 'receptionist', 'patients-page'],
  ])('lets %s open for a %s', async (path, role, page) => {
    open(path, role);

    await shows(page);
  });

  it.each([
    ['/assistants', 'assistant'],
    ['/roles', 'assistant'],
    ['/templates', 'assistant'],
    ['/doctors', 'receptionist'],
    ['/reports', 'receptionist'],
    ['/agent', 'pharmacist'],
  ])('sends %s home for a %s', async (path, role) => {
    open(path, role);

    await shows('dashboard-page');
    expect(window.location.pathname).toBe('/');
  });

  it.each(['/patients', '/assistants', '/roles', '/settings', '/agent'])('shows a guest the restricted notice on %s', async (path) => {
    store.dispatch(enterGuestMode());

    open(path);

    await shows('Sign In or Create Account');
    expect(screen.queryByText(/-page$/)).not.toBeInTheDocument();
  });

  it('lets a guest open a page that is not restricted', async () => {
    store.dispatch(enterGuestMode());

    open('/appointments');

    await shows('appointments-page');
  });

  it('returns to sign-in after logout', async () => {
    open('/', 'doctor');
    await shows('doctor-dashboard-page');

    act(() => { store.dispatch(logout()); });

    await shows('login-page');
  });
});
