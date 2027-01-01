import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { useMembers } from '../hooks/useMembers';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { teamService } from '../services/teamService';
import { useAuthStore } from '../store/authStore';
import { extractErrorMessage } from '../utils/errorUtils';
import type { Invitation } from '../types';
import { TeamHeader } from '../components/team/TeamHeader';
import { TeamTabs, type TeamTab } from '../components/team/TeamTabs';
import { MembersTable } from '../components/team/MembersTable';
import { InvitationsTable } from '../components/team/InvitationsTable';
import { ConfirmationDialog } from '../components/team/ConfirmationDialog';
import { InviteMemberPanel, type CreatedInvitation } from '../components/team/InviteMemberPanel';

const REQUEST_FAILED = 'Invitation request failed. Check your connection and retry.';

export default function TeamPage() {
  const user = useAuthStore((state) => state.user);
  // Remount on account/workspace change so a generated link never crosses sessions.
  return <TeamContent key={`${user?.workspaceId ?? ''}:${user?.id ?? ''}`} />;
}

function TeamContent() {
  const demo = useAuthStore(state => state.workspace?.isDemo);
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'admin';
  const isSplit = useMediaQuery('(min-width: 1280px)');
  const members = useMembers();
  const invites = useQuery({
    queryKey: ['invitations', user?.workspaceId, user?.id],
    queryFn: ({ signal }) => teamService.invitations(signal),
    enabled: isAdmin && !demo,
    refetchInterval: 15_000,
    refetchOnWindowFocus: 'always',
  });

  const [activeTab, setActiveTab] = useState<TeamTab>('members');
  const [panelOpen, setPanelOpen] = useState(false);
  const [initialEmail, setInitialEmail] = useState('');
  const [created, setCreated] = useState<CreatedInvitation | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [confirmTarget, setConfirmTarget] = useState<Invitation | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [pendingLinkDismiss, setPendingLinkDismiss] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  const change = useCallback(async (action: () => Promise<void>) => {
    if (locked.current) return;
    const session = useAuthStore.getState().token;
    locked.current = true;
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      setError(extractErrorMessage(cause, REQUEST_FAILED));
    } finally {
      if (session === useAuthStore.getState().token) await invites.refetch();
      setBusy(false);
      locked.current = false;
    }
  }, [invites]);

  const closePanel = useCallback(() => {
    setPanelOpen(false);
    setCreated(null);
    setCopied(false);
    setCopyFeedback(null);
    setError(null);
    setInitialEmail('');
    setPendingLinkDismiss(false);
  }, []);

  const requestClosePanel = useCallback(() => {
    if (created && !copied) {
      setPendingLinkDismiss(true);
      return;
    }
    closePanel();
  }, [closePanel, copied, created]);

  const openInvitePanel = useCallback((email = '') => {
    setNotice('');
    setError(null);
    setCopyFeedback(null);
    setInitialEmail(email);
    setPanelOpen(true);
  }, []);

  const create = useCallback((recipient: string) => {
    void change(async () => {
      const result = await teamService.create(recipient.trim());
      setCreated(result);
      setCopied(false);
      setCopyFeedback(null);
      setError(null);
      setNotice('');
      setInitialEmail('');
      setPanelOpen(true);
    });
  }, [change]);

  const revoke = useCallback((row: Invitation) => {
    setConfirmError(null);
    void change(async () => {
      try {
        await teamService.revoke(row.id);
        setConfirmTarget(null);
        if (created?.invitation.id === row.id) closePanel();
        setNotice(`Invitation to ${row.email} cancelled.`);
      } catch (cause) {
        setConfirmError(extractErrorMessage(cause, REQUEST_FAILED));
      }
    });
  }, [change, closePanel, created]);

  const copy = useCallback(async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.invitationLink);
      setCopied(true);
      setCopyFeedback('Invitation link copied.');
    } catch {
      setCopyFeedback('Clipboard unavailable. Select the invitation link and copy it manually.');
      const input = document.getElementById('invite-link') as HTMLInputElement | null;
      input?.focus();
      input?.select();
    }
  }, [created]);

  const rows = useMemo(() => invites.data ?? [], [invites.data]);
  const occupied = useMemo(() => new Set(rows
    .filter((row) => ['pending', 'activation_pending', 'accepted'].includes(row.status))
    .map((row) => row.email)), [rows]);
  const memberEmails = useMemo(() => new Set(members.data?.map((member) => member.email) ?? []), [members.data]);
  const memberCount = members.data?.length;

  const panel = panelOpen && (
    <InviteMemberPanel
      key={isSplit ? 'split-invite' : 'overlay-invite'}
      isSplit={isSplit}
      created={created}
      initialEmail={initialEmail}
      isBusy={busy}
      error={error}
      copyFeedback={copyFeedback}
      onSubmit={create}
      onCopy={() => void copy()}
      onDismissLink={requestClosePanel}
      onClose={requestClosePanel}
    />
  );

  return (
    <DashboardLayout
      header={
        <TeamHeader
          activeCount={memberCount}
          isLoading={members.isPending}
          onInvite={demo ? undefined : () => openInvitePanel()}
        />
      }
      aside={isSplit ? panel : undefined}
    >
      <div className="pt-3 sm:pt-4 pb-3">
        {demo ? <h2 className="text-sm font-medium">Members · Read only</h2> : <TeamTabs
          active={activeTab}
          onChange={setActiveTab}
          memberCount={memberCount}
          invitationCount={rows.length}
        />}
      </div>

      {notice && (
        <p role="status" className="mb-3 text-sm text-secondary">{notice}</p>
      )}

      {activeTab === 'members' ? (
        <section id="team-panel-members" role={demo ? undefined : 'tabpanel'} aria-labelledby={demo ? undefined : 'team-tab-members'} tabIndex={0}>
          <MembersTable
            members={members.data ?? []}
            currentUserId={user?.id}
            isLoading={members.isPending}
            isError={members.isError}
            onRetry={() => void members.refetch()}
          />
        </section>
      ) : (
        <section id="team-panel-invitations" role="tabpanel" aria-labelledby="team-tab-invitations" tabIndex={0}>
          <InvitationsTable
            invitations={rows}
            occupiedEmails={occupied}
            memberEmails={memberEmails}
            isLoading={invites.isPending}
            isError={invites.isError}
            busyInvitationId={busy ? confirmTarget?.id ?? null : null}
            onRetry={() => void invites.refetch()}
            onRevokeRequest={(row) => {
              setConfirmError(null);
              setConfirmTarget(row);
            }}
            onReissue={(row) => create(row.email)}
          />
        </section>
      )}

      {!isSplit && panel}

      {confirmTarget && (
        <ConfirmationDialog
          titleId="revoke-invitation-title"
          title={confirmTarget.status === 'pending' ? 'Revoke invitation?' : 'Cancel onboarding?'}
          description={
            <>
              Revoke the invitation to <span className="font-semibold text-ink break-all">{confirmTarget.email}</span>?
              {confirmTarget.status === 'activation_pending'
                ? ' Any incomplete registration for this invitation will be removed.'
                : ' The invitation link will stop working immediately.'}
            </>
          }
          confirmLabel={confirmTarget.status === 'pending' ? 'Revoke invitation' : 'Cancel onboarding'}
          isBusy={busy}
          errorMessage={confirmError}
          onCancel={() => {
            if (!busy) setConfirmTarget(null);
          }}
          onConfirm={() => revoke(confirmTarget)}
        />
      )}

      {pendingLinkDismiss && (
        <ConfirmationDialog
          titleId="dismiss-link-title"
          title="Dismiss uncopied invitation link?"
          description="This link cannot be retrieved later. Copy it before dismissing."
          confirmLabel="Dismiss link"
          cancelLabel="Keep link"
          onCancel={() => setPendingLinkDismiss(false)}
          onConfirm={closePanel}
        />
      )}
    </DashboardLayout>
  );
}
