import { http, HttpResponse } from 'msw';
import type { Lead } from '../../src/types';
import { apiUrl } from './api';

export function createLeadsListHandler(
  leads: Lead[],
  options: { requests?: URL[] } = {}
) {
  return http.get(apiUrl('/leads'), ({ request }) => {
    const url = new URL(request.url);
    options.requests?.push(url);

    const params = url.searchParams;
    const status = params.get('status');
    const source = params.get('source');
    const search = params.get('search')?.toLowerCase();
    const sort = params.get('sort');
    const page = Number(params.get('page') ?? '1');
    const limit = Number(params.get('limit') ?? '10');

    let filtered = [...leads];

    if (status) {
      filtered = filtered.filter((lead) => lead.status === status);
    }
    if (source) {
      filtered = filtered.filter((lead) => lead.source === source);
    }
    if (search) {
      filtered = filtered.filter(
        (lead) =>
          lead.name.toLowerCase().includes(search) ||
          lead.email.toLowerCase().includes(search)
      );
    }

    filtered.sort((a, b) => {
      const difference = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return sort === 'oldest' ? difference : -difference;
    });

    const total = filtered.length;
    const pages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const data = filtered.slice(start, start + limit);

    return HttpResponse.json({
      success: true,
      message: 'Leads retrieved successfully',
      data,
      pagination: { total, page, pages, limit },
    });
  });
}
