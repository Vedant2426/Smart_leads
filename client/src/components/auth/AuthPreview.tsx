/** Static, clearly labelled example workspace. No private data is fetched before sign in. */
const EXAMPLE_LEADS = [
  { name: 'Amelia Hart', status: 'New', assignee: 'Maya Brooks' },
  { name: 'Oliver Bennett', status: 'Contacted', assignee: 'Noah Ellis' },
  { name: 'Isla Ward', status: 'Qualified', assignee: 'Maya Brooks' },
  { name: 'Leo Foster', status: 'Won', assignee: 'Noah Ellis' },
] as const;

export const AuthPreview: React.FC = () => (
  <div className="w-full max-w-[30rem] space-y-4" aria-label="Example workspace preview">
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-xs font-medium text-muted uppercase tracking-wide">Example workspace</p>
        <h2 className="mt-1 text-subheading font-semibold text-ink">Northstar Studio</h2>
      </div>
      <span className="text-xs text-muted shrink-0">Fictional data</span>
    </div>

    <div className="border border-divider rounded-control bg-white overflow-hidden">
      <div className="table-scroll">
        <table className="data-table" aria-label="Example lead list">
          <thead>
            <tr>
              <th scope="col">Lead</th>
              <th scope="col">Status</th>
              <th scope="col">Assigned to</th>
            </tr>
          </thead>
          <tbody>
            {EXAMPLE_LEADS.map((lead) => (
              <tr key={lead.name}>
                <td className="font-medium text-ink break-words">{lead.name}</td>
                <td className={`whitespace-nowrap ${lead.status === 'Won' ? 'text-success' : 'text-secondary'}`}>
                  {lead.status}
                </td>
                <td className="text-secondary whitespace-nowrap">{lead.assignee}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>

  </div>
);
