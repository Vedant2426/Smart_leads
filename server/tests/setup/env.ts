import { TEST_JWT_SECRET } from '../helpers/constants';

// Must run before any application module imports the eagerly-validated env config.
process.env.NODE_ENV = 'test';
process.env.PORT = '5100';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/smart-leads-test-placeholder';
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.JWT_EXPIRES_IN = '1h';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.FRONTEND_URL = 'http://localhost:5173';

// Never inherit external administrative credentials into tests.
delete process.env.ADMIN_NAME;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;
