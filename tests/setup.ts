import dotenv from 'dotenv';
dotenv.config({ quiet: true });
if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
)
  throw new Error('TEST_DATABASE_URL must explicitly point to a database ending in _test.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.UPLOAD_DIR = '.runtime/test-uploads';
process.env.INITIAL_ADMIN_NAME = 'Test Patron';
process.env.INITIAL_ADMIN_PASSWORD = 'Only-Test-Initial-Password!';
