import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeStore } from './store';
import { logout, exitGuestMode, enterGuestMode, getMe } from '../features/authSlice';
import { sendAgentChatMessage } from '../features/agentChatSlice';
import { sendAgentMessage } from '../api/agent';

vi.mock('../api/agent', () => ({ sendAgentMessage: vi.fn() }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const reply = (content) => ({ content, toolCalled: false, conversationState: { intent: 'x', slots: {} } });

const signedIn = () => ({
  doctors: { ...makeStore().getState().doctors, data: [{ _id: 'd1' }], count: 1 },
  auth: { user: { _id: 'u1' }, isAuthenticated: true, loading: false, error: null, isGuest: false },
  agentChat: {
    messages: [{ role: 'user', content: 'private' }],
    loading: false,
    error: null,
    isOpen: true,
    conversationState: { intent: 'x', slots: { patientId: 'p1' } },
  },
});

describe.each([
  ['logout', logout],
  ['guest exit', exitGuestMode],
])('store on %s', (_name, endSession) => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('drops the chat and everything else the session loaded', () => {
    const fresh = makeStore().getState();
    const store = makeStore(signedIn());

    store.dispatch(endSession());

    expect(store.getState().agentChat).toEqual(fresh.agentChat);
    expect(store.getState().doctors).toEqual(fresh.doctors);
    expect(store.getState().auth).toEqual(fresh.auth);
  });

  it('keeps the screen preferences', () => {
    const store = makeStore({ ...signedIn(), ui: { sidebarOpen: false, darkMode: true } });

    store.dispatch(endSession());

    expect(store.getState().ui).toEqual({ sidebarOpen: false, darkMode: true });
  });

  it('ignores a chat reply that arrives afterwards', async () => {
    let resolve;
    sendAgentMessage.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const store = makeStore(signedIn());
    const pending = store.dispatch(sendAgentChatMessage({ message: 'who is next?' }));

    store.dispatch(endSession());
    resolve(reply('patient details'));
    await pending;

    expect(store.getState().agentChat.messages).toEqual([]);
    expect(store.getState().agentChat.conversationState).toBeNull();
    expect(store.getState().agentChat.loading).toBe(false);
  });

  it('ignores an error that arrives afterwards', async () => {
    let reject;
    sendAgentMessage.mockReturnValueOnce(new Promise((_done, fail) => { reject = fail; }));
    const store = makeStore(signedIn());
    const pending = store.dispatch(sendAgentChatMessage({ message: 'who is next?' }));

    store.dispatch(endSession());
    reject(new Error('late'));
    await pending;

    expect(store.getState().agentChat.error).toBeNull();
  });
});

describe('store when the saved session is rejected', () => {
  it('drops what was loaded', () => {
    const store = makeStore(signedIn());

    store.dispatch(getMe.rejected(null, 'request-1'));

    expect(store.getState().agentChat).toEqual(makeStore().getState().agentChat);
    expect(store.getState().doctors).toEqual(makeStore().getState().doctors);
    expect(store.getState().auth.isAuthenticated).toBe(false);
  });
});

describe('store in the next session', () => {
  it('still takes replies', async () => {
    sendAgentMessage.mockResolvedValueOnce(reply('hello'));
    const store = makeStore(signedIn());
    store.dispatch(logout());
    store.dispatch(enterGuestMode());

    await store.dispatch(sendAgentChatMessage({ message: 'hi' }));

    expect(store.getState().agentChat.messages.map((m) => m.content)).toEqual(['hi', 'hello']);
  });
});
