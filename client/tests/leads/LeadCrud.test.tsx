import { http, HttpResponse } from 'msw';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LeadsTable } from '../../src/components/leads/LeadsTable';
import { useAuthStore } from '../../src/store/authStore';
import { makeUser } from '../fixtures/auth';
import { makeLead } from '../fixtures/leads';
import { createDeferred } from '../helpers/async';
import { createLeadsListHandler } from '../helpers/leadsApi';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

function authenticate(role: 'admin' | 'sales') {
  act(() => {
    useAuthStore.getState().setAuth(
      makeUser({ role }),
      `synthetic-${role}-token`
    );
  });
}

describe('lead create, edit and delete flows', () => {
  it('validates and submits a new lead from the create modal', async () => {
    const user = userEvent.setup();
    const existing = makeLead({ name: 'Existing Synthetic Lead' });
    const requestBodies: unknown[] = [];
    const gate = createDeferred();

    server.use(
      createLeadsListHandler([existing]),
      http.post(apiUrl('/leads'), async ({ request }) => {
        requestBodies.push(await request.json());
        await gate.promise;
        return HttpResponse.json(
          {
            success: true,
            message: 'Lead created successfully',
            data: makeLead({ name: 'Created Synthetic Lead' }),
          },
          { status: 201 }
        );
      })
    );

    authenticate('sales');
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('Existing Synthetic Lead')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /add lead/i }));
    expect(screen.getByText('Create New Lead')).toBeInTheDocument();
    const form = screen
      .getByRole('button', { name: /create lead/i })
      .closest('form') as HTMLFormElement;

    await user.click(within(form).getByRole('button', { name: /create lead/i }));
    expect(await within(form).findByText('Name must be at least 2 characters')).toBeInTheDocument();
    expect(within(form).getByText('Invalid email address')).toBeInTheDocument();
    expect(requestBodies).toHaveLength(0);

    await user.type(within(form).getByLabelText('Full Name'), 'Created Synthetic Lead');
    await user.type(within(form).getByLabelText('Email'), 'created@example.test');
    await user.selectOptions(within(form).getByLabelText('Status'), 'contacted');
    await user.selectOptions(within(form).getByLabelText('Source'), 'referral');
    await user.click(within(form).getByRole('button', { name: /create lead/i }));

    expect(await within(form).findByRole('button', { name: /creating/i })).toBeDisabled();
    expect(requestBodies).toEqual([
      {
        name: 'Created Synthetic Lead',
        email: 'created@example.test',
        status: 'contacted',
        source: 'referral',
      },
    ]);

    gate.resolve();
    await waitFor(() => {
      expect(screen.queryByText('Create New Lead')).not.toBeInTheDocument();
    });
  });

  it('prefills and validates edits before sending an update request', async () => {
    const user = userEvent.setup();
    const lead = makeLead({
      name: 'Original Synthetic Lead',
      email: 'original@example.test',
      status: 'new',
      source: 'website',
    });
    const updateBodies: unknown[] = [];
    const updateUrls: string[] = [];

    server.use(
      createLeadsListHandler([lead]),
      http.put(apiUrl(`/leads/${lead._id}`), async ({ request }) => {
        const body = await request.json();
        updateUrls.push(request.url);
        updateBodies.push(body);
        return HttpResponse.json({
          success: true,
          message: 'Lead updated successfully',
          data: { ...lead, ...(body as object) },
        });
      })
    );

    authenticate('sales');
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('Original Synthetic Lead')).toBeInTheDocument();

    await user.click(screen.getByTitle('Edit'));
    expect(screen.getByText('Edit Lead')).toBeInTheDocument();
    expect(screen.getByLabelText('Full Name')).toHaveValue('Original Synthetic Lead');
    expect(screen.getByLabelText('Email')).toHaveValue('original@example.test');

    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'user@localhost');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText('Invalid email address')).toBeInTheDocument();
    expect(updateBodies).toHaveLength(0);

    await user.clear(screen.getByLabelText('Full Name'));
    await user.type(screen.getByLabelText('Full Name'), 'Updated Synthetic Lead');
    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'updated@example.test');
    await user.selectOptions(screen.getByLabelText('Status'), 'won');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(updateBodies).toEqual([
        {
          name: 'Updated Synthetic Lead',
          email: 'updated@example.test',
          status: 'won',
          source: 'website',
        },
      ]);
    });
    expect(updateUrls[0]).toBe(apiUrl(`/leads/${lead._id}`));
    await waitFor(() => {
      expect(screen.queryByText('Edit Lead')).not.toBeInTheDocument();
    });
  });

  it('allows an admin to cancel or confirm lead deletion', async () => {
    const user = userEvent.setup();
    const lead = makeLead({ name: 'Deletable Synthetic Lead' });
    const deleteRequests: string[] = [];

    server.use(
      createLeadsListHandler([lead]),
      http.delete(apiUrl(`/leads/${lead._id}`), ({ request }) => {
        deleteRequests.push(request.url);
        return HttpResponse.json({
          success: true,
          message: 'Lead deleted successfully',
          data: null,
        });
      })
    );

    authenticate('admin');
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('Deletable Synthetic Lead')).toBeInTheDocument();

    await user.click(screen.getByTitle('Delete'));
    expect(screen.getByText('Delete Lead')).toBeInTheDocument();
    expect(screen.getByText(/Are you sure you want to delete/)).toHaveTextContent(
      'Deletable Synthetic Lead'
    );

    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(screen.queryByText('Delete Lead')).not.toBeInTheDocument();
    expect(deleteRequests).toHaveLength(0);

    await user.click(screen.getByTitle('Delete'));
    await user.click(screen.getByText('Delete', { selector: 'button' }));

    await waitFor(() => {
      expect(deleteRequests).toHaveLength(1);
    });
    expect(deleteRequests[0]).toBe(apiUrl(`/leads/${lead._id}`));
    await waitFor(() => {
      expect(screen.queryByText('Delete Lead')).not.toBeInTheDocument();
    });
  });
});
