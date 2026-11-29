import 'dotenv/config';
import { startServer } from '../server/index.js';

process.env.NODE_ENV = 'production';
startServer();
