import { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { Parser } from '@json2csv/plainjs';
import { LeadService } from '../services';
import { LeadQueryParams } from '../validators';
import { asyncHandler, sendSuccess, sendPaginated } from '../utils';

const CSV_FORMULA_PREFIX = /^\s*[=+\-@\t\r]/;

const sanitizeCsvText = (value: string): string => {
  return CSV_FORMULA_PREFIX.test(value) ? `'${value}` : value;
};

export class LeadController {
  static getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as LeadQueryParams;
    const result = await LeadService.getAll(req.user!, query);
    sendPaginated(res, result.leads, result.pagination, 'Leads retrieved successfully');
  });

  static getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const lead = await LeadService.getById(req.user!, req.params.id);
    sendSuccess(res, lead, 'Lead retrieved successfully');
  });

  static create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const lead = await LeadService.create(req.user!, req.body);
    sendSuccess(res, lead, 'Lead created successfully', StatusCodes.CREATED);
  });

  static update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const lead = await LeadService.update(req.user!, req.params.id, req.body);
    sendSuccess(res, lead, 'Lead updated successfully');
  });

  static delete = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    await LeadService.delete(req.user!, req.params.id);
    sendSuccess(res, null, 'Lead deleted successfully');
  });

  static exportCsv = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as LeadQueryParams;
    const leads = await LeadService.getFilteredForExport(req.user!, query);

    const fields = [
      { label: 'Name', value: 'name' },
      { label: 'Email', value: 'email' },
      { label: 'Status', value: 'status' },
      { label: 'Source', value: 'source' },
      { label: 'Created At', value: 'createdAt' },
    ];

    const rows = leads.map((lead) => ({
      name: sanitizeCsvText(lead.name),
      email: sanitizeCsvText(lead.email),
      status: lead.status,
      source: lead.source,
      createdAt: lead.createdAt,
    }));

    const parser = new Parser({ fields });
    const csv = parser.parse(rows);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=leads.csv');
    res.status(StatusCodes.OK).send(csv);
  });
}
