import { http, HttpResponse } from 'msw';
import { apiUrl } from '../helpers/api';
import { setupServer } from 'msw/node';

export const server = setupServer(http.get(apiUrl('/workspace/members'), () => HttpResponse.json({ success: true, data: [] })));
