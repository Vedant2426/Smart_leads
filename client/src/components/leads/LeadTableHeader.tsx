interface LeadColumn {
  label: string;
  dataCol: string;
  className?: string;
}

interface LeadTableHeaderProps {
  columns: LeadColumn[];
}

export const LeadTableHeader: React.FC<LeadTableHeaderProps> = ({ columns }) => (
  <thead>
    <tr>
      {columns.map((col) => (
        <th key={col.label} scope="col" data-col={col.dataCol} className={col.className}>
          {col.label}
        </th>
      ))}
    </tr>
  </thead>
);
