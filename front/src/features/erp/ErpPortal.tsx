import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api';

const erpUrl = import.meta.env.VITE_ERP_API_URL || 'https://futsi-erp-api.onrender.com';
const erpKey = 'bpower.erp.session';

export default function ErpPortal() {
  const [token, setToken] = useState(() => localStorage.getItem('futsi_token') || '');
  const [session, setSession] = useState(() => sessionStorage.getItem(erpKey) || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!token || session) return;
    const controller = new AbortController();
    setError('');
    apiRequest<{token:string}>('/erp/session/', token, {method:'POST', signal:controller.signal})
      .then(r => { if (!controller.signal.aborted) setSession(r.token); })
      .catch(e => {
        if (controller.signal.aborted) return;
        if (e.status === 401 || e.status === 403) setToken('');
        setError(e.status === 403 ? 'Entra con el correo y la contraseña del ERP.' :
          e.status === 401 ? 'Vuelve a iniciar sesión.' : 'No pudimos abrir el ERP. Intenta de nuevo.');
      });
    return () => controller.abort();
  }, [token, retry, session]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const username = String(form.get('username') || '').trim();
    const password = String(form.get('password') || '');
    try {
      if (username.includes('@')) {
        const response = await fetch(new URL('/api/v1/auth/login', erpUrl), {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({email:username,password}), redirect:'error',
        });
        if (!response.ok) {
          setError(response.status === 429 ? 'Espera 15 minutos antes de volver a intentar.' :
            response.status >= 500 ? 'El ERP no está disponible. Intenta de nuevo.' :
            'Revisa tu correo y contraseña del ERP.');
          return;
        }
        const {data} = await response.json();
        if (!data?.token) throw new Error();
        sessionStorage.setItem(erpKey, data.token);
        setSession(data.token);
        return;
      }
      const r = await apiRequest<{token:string}>('/auth/login/', '', {
        method:'POST', body: JSON.stringify({username,password}),
      });
      localStorage.setItem('futsi_token', r.token);
      setToken(r.token);
    } catch { setError('No se pudo iniciar sesión. Revisa tus datos o vuelve a intentarlo.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    function changed(e: StorageEvent) {
      if (!sessionStorage.getItem(erpKey) && e.key === 'futsi_token' && e.newValue !== token) location.reload();
    }
    async function logout(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== document.querySelector('iframe')?.contentWindow ||
          !event.data?.erpLogout) return;
      if (sessionStorage.getItem(erpKey)) {
        sessionStorage.removeItem(erpKey);
        setToken('');
        setSession('');
        return;
      }
      setSession('');
      localStorage.removeItem('futsi_token');
      setToken('');
      try { await apiRequest('/auth/logout/', token, {method:'POST'}); }
      catch { setError('Se cerró la sesión local. No pudimos confirmar el cierre en el servidor.'); }
    }
    window.addEventListener('message', logout);
    window.addEventListener('storage', changed);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('message', logout);
    };
  }, [token]);

  if (session) return <iframe title="ERP BPower" src="/erp/index.html"
    className="block h-dvh w-full border-0"
    onLoad={e => e.currentTarget.contentWindow?.postMessage({erpSession:session}, location.origin)} />;

  return <main className="grid min-h-dvh place-items-center bg-slate-50 p-4 text-slate-900">
    <section className="grid w-full max-w-sm gap-5 rounded-2xl bg-white p-6 shadow-lg">
      <img className="w-28" src="/logo-futsi.png" alt="Futsi" />
      <h1 className="text-2xl font-bold">ERP BPower</h1>
      {error && <p role="alert">{error}</p>}
      {token ? error ? <button className="min-h-11" onClick={()=>setRetry(n=>n+1)}>Reintentar</button>
        : <p role="status">Comprobando acceso…</p> :
        <form onSubmit={login} className="grid gap-4">
          <label>Correo del ERP o usuario de Futsi<input required name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} className="mt-1 block min-h-11 w-full rounded-lg border p-2" /></label>
          <label>Contraseña<input required type="password" name="password" autoComplete="current-password" className="mt-1 block min-h-11 w-full rounded-lg border p-2" /></label>
          <button disabled={busy} className="min-h-11 rounded-lg bg-emerald-900 font-semibold text-white">{busy?'Entrando…':'Entrar'}</button>
        </form>}
      <a className="flex min-h-11 items-center justify-center" href="#/">Volver a Futsi</a>
    </section>
  </main>;
}
