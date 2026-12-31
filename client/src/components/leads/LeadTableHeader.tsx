interface LeadTableHeaderProps {
  columns: { label: string; className?: string }[];
}

export const LeadTableHeader: React.FC<LeadTableHeaderProps> = ({ columns }) => (
  <thead>
    <tr>
      {columns.map((col) => (
        <th
          key={col.label}
          scope="col"
          className={col.className}
        >
          {col.label}
        </th>
      ))}
    </tr>
  </thead>
);
