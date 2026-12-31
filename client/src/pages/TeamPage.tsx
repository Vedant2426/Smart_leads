import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { useMembers } from '../hooks/useMembers';
import { teamService } from '../services/teamService';
import { useAuthStore } from '../store/authStore';
import { extractErrorMessage } from '../utils/errorUtils';
import type { Invitation } from '../types';
import './team.css';

const dateTime = (value: string) => new Date(value).toLocaleString();
const statuses = { pending: 'Pending', activation_pending: 'Activation pending', accepted: 'Accepted', expired: 'Expired', revoked: 'Revoked' };

function TableHead({ columns }: { columns: string[] }) {
  return <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>;
}

export default function TeamPage() {
  const { workspace, user } = useAuthStore();
  const members = useMembers();
  const invites = useQuery({
    queryKey: ['invitations', user?.workspaceId, user?.id],
    queryFn: ({ signal }) => teamService.invitations(signal),
    refetchInterval: 15_000,
    refetchOnWindowFocus: 'always',
  });
  const [email, setEmail] = useState('');
  const [created, setCreated] = useState<{ invitation: Invitation; invitationLink: string } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  async function change(action: () => Promise<void>) {
    if (locked.current) return;
    const session = useAuthStore.getState().token;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(extractErrorMessage(error, 'Invitation request failed. Check your connection and retry.'));
    } finally {
      if (session === useAuthStore.getState().token) await invites.refetch();
      setBusy(false);
      locked.current = false;
    }
  }

  function revoke(row: Invitation) {
    void change(async () => {
      await teamService.revoke(row.id);
      if (created?.invitation.id === row.id) setCreated(null);
      setMessage(`Invitation to ${row.email} cancelled.`);
    });
  }

  function create(recipient: string) {
    void change(async () => {
      setCreated(await teamService.create(recipient.trim()));
      setEmail('');
    });
  }

  async function copy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.invitationLink);
      setMessage('Invitation link copied.');
    } catch {
      setMessage('Clipboard unavailable. Select the invitation link and copy it manually.');
    }
  }

  const rows = invites.data ?? [];
  const occupied = new Set(rows
    .filter(row => ['pending', 'activation_pending', 'accepted'].includes(row.status))
    .map(row => row.email));
  const memberEmails = new Set(members.data?.map(member => member.email));
  return <DashboardLayout><article className="team-screen">
    <header><h1>Team</h1><p>{workspace?.name}</p></header>
    <section><h2>Active members</h2>
      {members.isError ? <p role="alert" className="inline-alert">Could not load members. <button className="btn btn-secondary" onClick={() => members.refetch()}>Retry members</button></p>
        : members.isPending ? <p role="status">Loading members…</p>
        : !members.data.length ? <p>No active members.</p>
        : <div className="table-scroll"><table className="data-table" aria-label="Active members"><TableHead columns={['Name', 'Email', 'Role', 'Membership', 'Joined']} />
          <tbody>{members.data.map(member => <tr key={member.id}><td>{member.name}</td><td>{member.email}</td><td>{member.role}</td><td>Active</td><td>{dateTime(member.joinedAt)}</td></tr>)}</tbody>
        </table></div>}
    </section>
    <section><h2>Invite a sales member</h2>
      <form onSubmit={event => { event.preventDefault(); create(email); }}>
        <label>Recipient email<input className="input" type="email" maxLength={254} required value={email} onChange={event => setEmail(event.target.value)} /></label>
        <button className="btn btn-primary" disabled={busy}>Generate invitation link</button>
      </form>
      {created && <div className="link-output"><label>Invitation link for {created.invitation.email}<input className="input" readOnly value={created.invitationLink} onFocus={event => event.target.select()} /></label>
        <p>Copy this link now. It cannot be retrieved later. Expires {dateTime(created.invitation.expiresAt)}.</p>
        <button className="btn btn-secondary" onClick={copy}>Copy link</button> <button className="btn btn-secondary" onClick={() => { setCreated(null); setMessage(''); }}>Dismiss link</button>
      </div>}
      <p role="status">{message}</p>
    </section>
    <section><h2>Invitations</h2>
      {invites.isError ? <p role="alert" className="inline-alert">Could not load invitations. <button className="btn btn-secondary" onClick={() => invites.refetch()}>Retry invitations</button></p>
        : invites.isPending ? <p role="status">Loading invitations…</p>
        : !rows.length ? <p>No invitations yet.</p>
        : <div className="table-scroll"><table className="data-table" aria-label="Invitations"><TableHead columns={['Recipient', 'Status', 'Expires', 'Action']} />
          <tbody>{rows.map(row => <tr key={row.id}><td>{row.email}</td><td>{statuses[row.status]}</td><td>{dateTime(row.expiresAt)}</td><td>
            {(row.status === 'pending' || row.status === 'activation_pending') && (
              <button className="btn btn-secondary" disabled={busy} onClick={() => revoke(row)}>
                {row.status === 'pending' ? 'Revoke' : 'Cancel onboarding'}
              </button>
            )}
            {(row.status === 'expired' || row.status === 'revoked') && !occupied.has(row.email) && !memberEmails.has(row.email) && <button className="btn btn-secondary" disabled={busy} onClick={() => create(row.email)}>Reissue</button>}
          </td></tr>)}</tbody>
        </table></div>}
    </section>
  </article></DashboardLayout>;
}
