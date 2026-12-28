/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './auth/AuthProvider.tsx';
import { UndoProvider } from './undo/UndoProvider.tsx';
import './index.css';

import {setErpToken} from './auth/sessionExpiry';
if (window.parent === window) {
  location.replace('/#/erp');
} else {
  function open(event: MessageEvent) {
    if (event.origin !== location.origin || event.source !== window.parent ||
        typeof event.data?.erpSession !== 'string') return;
    window.removeEventListener('message', open);
    setErpToken(event.data.erpSession);
    createRoot(document.getElementById('root')!).render(
      <AuthProvider><UndoProvider><App /></UndoProvider></AuthProvider>
    );
  }
  window.addEventListener('message', open);
}
