import { isAnyOf } from '@reduxjs/toolkit';
import { logout, exitGuestMode, getMe } from '../features/authSlice';

const isSessionEnd = isAnyOf(logout, exitGuestMode);

/**
 * When a session ends, every slice goes back to its initial state so the next
 * person in this tab starts empty. `ui` (theme, sidebar) belongs to the device.
 * A rejected `getMe` also drops the loaded data, and leaves `auth` to its own
 * reducer.
 */
export const withSessionReset = (reducer) => (state, action) => {
  if (state && isSessionEnd(action)) {
    return reducer({ ui: state.ui }, action);
  }
  if (state && getMe.rejected.match(action)) {
    return reducer({ ui: state.ui, auth: state.auth }, action);
  }
  return reducer(state, action);
};

/** Keeps a request started before the session ended out of the next one. */
export const createStaleReplyFilter = () => {
  let session = 0;
  const startedIn = new Map();
  return () => (next) => (action) => {
    if (isSessionEnd(action)) session += 1;
    const { requestId, requestStatus } = action.meta ?? {};
    if (requestId) {
      if (requestStatus === 'pending') {
        startedIn.set(requestId, session);
      } else {
        const started = startedIn.get(requestId);
        startedIn.delete(requestId);
        if (started !== undefined && started !== session) return action;
      }
    }
    return next(action);
  };
};
