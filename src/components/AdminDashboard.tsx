import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

interface AdminUser {
  id: string;
  email: string;
  username: string;
  createdAt: string;
  lastSignInAt: string | null;
}

interface UserData {
  matches: Record<string, unknown>[];
  events: Record<string, unknown>[];
  profile: Record<string, unknown> | null;
  goals: Record<string, unknown> | null;
  truncated: boolean;
}

interface AdminDashboardProps {
  client: SupabaseClient;
  session: Session;
  theme: 'dark' | 'light';
  onClose: () => void;
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sì' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function formatDate(value: unknown): string {
  if (typeof value !== 'string') return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('it-IT');
}

export function AdminDashboard({ client, session, theme, onClose }: AdminDashboardProps) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [loadedUserData, setLoadedUserData] = useState<{ userId: string; data: UserData } | null>(null);
  const [search, setSearch] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');

  const invoke = useCallback(async <T,>(payload: Record<string, unknown>): Promise<T> => {
    const { data, error } = await client.functions.invoke<T>('admin-console', { body: payload });
    if (error) throw new Error(error.message);
    if (!data) throw new Error('Supabase ha restituito una risposta vuota.');
    if (typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string') {
      throw new Error(data.error);
    }
    return data;
  }, [client]);

  const loadUsers = useCallback(async () => {
    try {
      const result = await invoke<{ users: AdminUser[] }>({ action: 'list-users' });
      setUsers(result.users);
      setSelectedUserId(current => current && result.users.some(user => user.id === current)
        ? current
        : '');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setLoadingUsers(false);
    }
  }, [invoke]);

  useEffect(() => {
    let active = true;
    invoke<{ users: AdminUser[] }>({ action: 'list-users' })
      .then(result => {
        if (!active) return;
        setUsers(result.users);
        setSelectedUserId(current => current && result.users.some(user => user.id === current)
          ? current
          : '');
      })
      .catch(error => {
        if (active) setErrorMessage(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (active) setLoadingUsers(false);
      });
    return () => { active = false; };
  }, [invoke]);

  useEffect(() => {
    if (!selectedUserId) return;
    let active = true;
    invoke<UserData>({ action: 'user-data', userId: selectedUserId })
      .then(data => {
        if (active) setLoadedUserData({ userId: selectedUserId, data });
      })
      .catch(error => {
        if (active) setErrorMessage(error instanceof Error ? error.message : String(error));
      });
    return () => { active = false; };
  }, [invoke, selectedUserId]);

  const utentiFiltrati = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('it-IT');
    if (!needle) return users;
    return users.filter(user =>
      `${user.username} ${user.email} ${user.id}`.toLocaleLowerCase('it-IT').includes(needle)
    );
  }, [search, users]);
  const selectedUser = users.find(user => user.id === selectedUserId) ?? null;
  const userData = loadedUserData?.userId === selectedUserId ? loadedUserData.data : null;
  const loadingData = Boolean(selectedUserId && !userData && !errorMessage);

  const eliminaAccount = async () => {
    if (!selectedUser || confirmation !== selectedUser.email) return;
    if (!window.confirm(`Eliminare definitivamente l’account ${selectedUser.email}? L’azione non può essere annullata.`)) return;
    setDeleting(true);
    setErrorMessage('');
    setNotice('');
    try {
      await invoke({ action: 'delete-user', userId: selectedUser.id, confirmation });
      setSelectedUserId('');
      setConfirmation('');
      setNotice(`Account ${selectedUser.email} eliminato.`);
      setLoadingUsers(true);
      await loadUsers();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className="direstats-app admin-console" data-theme={theme}>
      <header className="admin-console-header">
        <div>
          <p className="admin-console-eyebrow">Area riservata</p>
          <h1>Admin<span>.</span></h1>
          <p className="admin-console-description">Sessione: {session.user.email ?? session.user.id}</p>
        </div>
        <button className="admin-console-back" type="button" onClick={onClose}>Torna a DireStats</button>
      </header>

      <p className="admin-console-privacy">
        Accesso amministrativo in sola lettura ai dati degli utenti. L’eliminazione di un account è definitiva e richiede una doppia conferma.
      </p>
      {errorMessage && <p className="admin-console-message admin-console-error" role="alert">{errorMessage}</p>}
      {notice && <p className="admin-console-message" role="status">{notice}</p>}

      <section className="admin-console-layout" aria-label="Gestione account">
        <aside className="admin-console-users">
          <div className="admin-console-section-heading">
            <h2>Account <span>{users.length}</span></h2>
            <button
              type="button"
              onClick={() => {
                setLoadingUsers(true);
                setErrorMessage('');
                void loadUsers();
              }}
              disabled={loadingUsers}
            >
              Aggiorna
            </button>
          </div>
          <input
            aria-label="Cerca account"
            placeholder="Cerca nome, email o ID"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
          {loadingUsers ? <p role="status">Caricamento account…</p> : (
            <ul>
              {utentiFiltrati.map(user => (
                <li key={user.id}>
                  <button
                    type="button"
                    className={selectedUserId === user.id ? 'is-selected' : ''}
                    aria-current={selectedUserId === user.id ? 'true' : undefined}
                    onClick={() => {
                      setErrorMessage('');
                      setNotice('');
                      setConfirmation('');
                      setSelectedUserId(user.id);
                    }}
                  >
                    <strong>{user.username || user.email || 'Account senza nome'}</strong>
                    <span>{user.email}</span>
                  </button>
                </li>
              ))}
              {utentiFiltrati.length === 0 && <li className="admin-console-empty">Nessun account trovato.</li>}
            </ul>
          )}
        </aside>

        <section className="admin-console-details" aria-label="Dettagli account selezionato">
          {!selectedUser && <p className="admin-console-empty">Seleziona un account per consultare i dati.</p>}
          {selectedUser && (
            <>
              <div className="admin-console-section-heading">
                <div>
                  <h2 className="admin-console-account-title">{selectedUser.username || selectedUser.email || 'Account'}</h2>
                  <p>{selectedUser.email}</p>
                </div>
                <span className="admin-console-readonly">Sola lettura</span>
              </div>
              <div className="admin-console-account-meta">
                <span>ID <code>{selectedUser.id}</code></span>
                <span>Creato {formatDate(selectedUser.createdAt)}</span>
                <span>Ultimo accesso {formatDate(selectedUser.lastSignInAt)}</span>
              </div>
              {loadingData ? <p role="status">Caricamento dati…</p> : userData && (
                <>
                  {userData.truncated && <p className="admin-console-message">Sono mostrate al massimo 1000 righe per elenco.</p>}
                  {userData.profile && (
                    <section className="admin-console-data-section">
                      <h3>Profilo</h3>
                      <DataTable rows={[userData.profile]} />
                    </section>
                  )}
                  <section className="admin-console-data-section">
                    <h3>Partite <span>{userData.matches.length}</span></h3>
                    <DataTable rows={userData.matches} empty="Nessuna partita salvata." />
                  </section>
                  <section className="admin-console-data-section">
                    <h3>Impegni <span>{userData.events.length}</span></h3>
                    <DataTable rows={userData.events} empty="Nessun impegno salvato." />
                  </section>
                  {userData.goals && (
                    <section className="admin-console-data-section">
                      <h3>Obiettivi focus</h3>
                      <DataTable rows={[userData.goals]} />
                    </section>
                  )}
                </>
              )}
              {selectedUser.id !== session.user.id && (
                <section className="admin-console-delete">
                  <h3>Elimina account</h3>
                  <p>Elimina l’utente da Supabase Auth. Scrivi l’indirizzo email esatto per abilitare il comando.</p>
                  <input
                    aria-label="Conferma email per eliminare l’account"
                    autoComplete="off"
                    value={confirmation}
                    onChange={event => setConfirmation(event.target.value)}
                    placeholder={selectedUser.email}
                  />
                  <button
                    type="button"
                    disabled={deleting || !selectedUser.email || confirmation !== selectedUser.email}
                    onClick={() => void eliminaAccount()}
                  >
                    {deleting ? 'Eliminazione…' : 'Elimina account definitivamente'}
                  </button>
                </section>
              )}
            </>
          )}
        </section>
      </section>
    </main>
  );
}

function DataTable({ rows, empty = 'Nessun dato.' }: { rows: Record<string, unknown>[]; empty?: string }) {
  if (rows.length === 0) return <p className="admin-console-empty">{empty}</p>;
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  return (
    <div className="admin-console-table-wrap">
      <table>
        <thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={String(row.id ?? index)}>
              {columns.map(column => <td key={column}>{displayValue(row[column])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
