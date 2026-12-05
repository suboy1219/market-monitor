import React from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../android/App';
import { rpc } from './bridge';
import { setSource } from './config';
async function start() {
  const result = await rpc<{ source: string }>('bootstrap');
  setSource(result.source);
  createRoot(document.getElementById('root')!).render(<App />);
}
void start().catch(error => { document.getElementById('root')!.textContent = `加载失败：${error.message}。请关闭面板后重新打开。`; });
